import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { EventEmitter } from "node:events";
import { Chess } from "chess.js";
import type { EvalLine } from "../../shared/types";

export interface EngineOptions {
  threads: number;
  hashMB: number;
  syzygyPath: string;
}

export interface RawInfo {
  depth: number;
  multipv: number;
  scoreCp?: number;
  scoreMate?: number;
  wdl?: [number, number, number];
  nodes: number;
  timeMs: number;
  tbHits: number;
  pvUci: string[];
}

// Parses one UCI info line. Defensive: unknown or missing fields are ignored.
// SF scores are from the side-to-move's perspective; blackToMove flips them to white's.
export function parseInfo(line: string, blackToMove = false): RawInfo | null {
  if (!line.startsWith("info ")) return null;
  const t = line.trim().split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let nodes = 0;
  let timeMs = 0;
  let tbHits = 0;
  let scoreCp: number | undefined;
  let scoreMate: number | undefined;
  let wdl: [number, number, number] | undefined;
  let pvUci: string[] = [];
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === "depth") depth = Number(t[++i]);
    else if (k === "multipv") multipv = Number(t[++i]);
    else if (k === "nodes") nodes = Number(t[++i]);
    else if (k === "time") timeMs = Number(t[++i]);
    else if (k === "tbhits") tbHits = Number(t[++i]);
    else if (k === "score") {
      const kind = t[++i];
      const val = Number(t[++i]);
      if (kind === "cp") scoreCp = val;
      else if (kind === "mate") scoreMate = val;
    } else if (k === "wdl") {
      wdl = [Number(t[++i]), Number(t[++i]), Number(t[++i])];
    } else if (k === "pv") {
      pvUci = t.slice(i + 1);
      break;
    } else if (k === "string") break;
  }
  if (blackToMove) {
    if (scoreCp !== undefined) scoreCp = -scoreCp;
    if (scoreMate !== undefined) scoreMate = -scoreMate;
  }
  // Progress-only lines like "info depth N currmove X" carry nothing to show.
  if (scoreCp === undefined && scoreMate === undefined && !pvUci.length) return null;
  return { depth, multipv, scoreCp, scoreMate, wdl, nodes, timeMs, tbHits, pvUci };
}

// Splits buffer+chunk into complete lines; the trailing partial line stays buffered.
export function pushChunk(buf: string, chunk: string): { lines: string[]; rest: string } {
  const parts = (buf + chunk).split("\n");
  return { lines: parts.slice(0, -1), rest: parts[parts.length - 1] ?? "" };
}

// Merges fresh search lines into a cache entry; deeper wins, ties go to more nodes.
export function mergeLines(into: Map<number, EvalLine>, lines: EvalLine[]): void {
  for (const l of lines) {
    const cur = into.get(l.multipv);
    if (!cur || l.depth > cur.depth || (l.depth === cur.depth && l.nodes > cur.nodes)) {
      into.set(l.multipv, l);
    }
  }
}

export function pvToSan(fen: string, pvUci: string[], max = 20): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pvUci.slice(0, max)) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const legal = chess
      .moves({ verbose: true })
      .find((m) => m.from === from && m.to === to && (promotion ? m.promotion === promotion : !m.promotion));
    if (!legal) break;
    out.push(legal.san);
    chess.move({ from, to, promotion });
  }
  return out;
}

// Drops cache lines above the requested line count so lower Lines cannot resurrect them.
export function pruneMultipv(inner: Map<number, EvalLine>, multiPV: number): void {
  for (const k of [...inner.keys()]) if (k > multiPV) inner.delete(k);
}

// SF19's FEN setup path exits(1) when the position changes; startpos+moves does not.
// Upstream candidate: reproduce on the official binary, then report. Tested: Homebrew stockfish 19.
export function positionCommand(moves: string[]): string {
  return moves.length ? `position startpos moves ${moves.join(" ")}` : "position startpos";
}

interface Waiter {
  resolve: () => void;
}

// GUI launches inherit launchd's PATH, not the shell's; probe common brew prefixes.
function resolveEngine(p: string): string {
  if (p !== "stockfish") return p;
  for (const c of ["/opt/homebrew/bin/stockfish", "/usr/local/bin/stockfish"]) {
    if (existsSync(c)) return c;
  }
  return p;
}

// UCI child process. Commands are serialized; info lines throttle to ~10 Hz.
export class Stockfish extends EventEmitter {
  ready = false;
  engineName = "";

  private proc: ChildProcessWithoutNullStreams | null = null;
  private opts: EngineOptions = { threads: 4, hashMB: 1024, syzygyPath: "" };
  private enginePath = "";
  private uciWaiter: Waiter | null = null;
  private readyWaiter: Waiter | null = null;
  private chain: Promise<void> = Promise.resolve();
  private lines = new Map<number, EvalLine>();
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;
  private currentFen = "";
  private stmBlack = false;
  private stopped = false;

  start(enginePath: string, opts: EngineOptions): void {
    this.stopped = false;
    this.enginePath = resolveEngine(enginePath);
    this.opts = opts;
    const proc = spawn(this.enginePath, [], { stdio: ["pipe", "pipe", "pipe"] });
    this.proc = proc;
    proc.on("error", (err) => this.fail(err));
    proc.on("exit", (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.ready = false;
      if (!this.stopped) this.emit("exit", code);
    });
    proc.stdout.on("data", (d) => this.onStdout(String(d)));
    proc.stderr.resume();
    this.timer = setInterval(() => this.flush(), 100);
    void this.handshake().catch((err: unknown) => this.fail(err));
  }

  setAnalysis(opts: { threads: number; hashMB: number }): void {
    this.opts.threads = opts.threads;
    this.opts.hashMB = opts.hashMB;
    this.send(`setoption name Threads value ${opts.threads}`);
    this.send(`setoption name Hash value ${opts.hashMB}`);
  }

  setSyzygyPath(path: string): void {
    this.opts.syzygyPath = path;
    this.send(`setoption name SyzygyPath value ${path}`);
  }

  analyze(fen: string, multiPV: number, moves: string[]): void {
    if (!this.proc || !this.ready) return;
    this.chain = this.chain
      .then(async () => {
        this.send("stop");
        const ready = this.waitFor("readyok");
        this.send("isready");
        await ready;
        if (!this.proc) return;
        // Switch root only once the old search stopped; late info lines belong to it.
        this.currentFen = fen;
        this.stmBlack = fen.split(" ")[1] === "b";
        this.lines.clear();
        this.dirty = false;
        this.settled = false;
        const hit = this.cache.get(fen);
        if (hit) {
          pruneMultipv(hit, multiPV);
          this.emit("lines", this.sorted(hit));
        }
        this.send(`setoption name MultiPV value ${multiPV}`);
        this.send(positionCommand(moves));
        this.send("go infinite");
      })
      .catch((err: unknown) => this.fail(err));
  }

  kill(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.proc?.kill();
    this.proc = null;
    this.ready = false;
  }

  private fail(err: unknown): void {
    this.ready = false;
    this.emit("error", err instanceof Error ? err : new Error(String(err)));
  }

  private send(cmd: string): void {
    this.proc?.stdin.write(cmd + "\n");
  }

  private waitFor(kind: "uciok" | "readyok"): Promise<void> {
    return new Promise((resolve) => {
      if (kind === "uciok") this.uciWaiter = { resolve };
      else this.readyWaiter = { resolve };
    });
  }

  private async handshake(): Promise<void> {
    const uciok = this.waitFor("uciok");
    this.send("uci");
    await uciok;
    this.send(`setoption name Threads value ${this.opts.threads}`);
    this.send(`setoption name Hash value ${this.opts.hashMB}`);
    this.send("setoption name UCI_ShowWDL value true");
    if (this.opts.syzygyPath) this.send(`setoption name SyzygyPath value ${this.opts.syzygyPath}`);
    const readyok = this.waitFor("readyok");
    this.send("isready");
    await readyok;
    this.ready = true;
    this.emit("ready");
  }

  private settled = true;
  private buf = "";

  private onStdout(chunk: string): void {
    const split = pushChunk(this.buf, chunk);
    this.buf = split.rest;
    for (const line of split.lines) {
      const l = line.trim();
      if (!l) continue;
      if (l.startsWith("id name ")) {
        this.engineName = l.slice(8).trim();
      } else if (l === "uciok") {
        this.uciWaiter?.resolve();
        this.uciWaiter = null;
      } else if (l === "readyok") {
        this.readyWaiter?.resolve();
        this.readyWaiter = null;
      } else if (l.startsWith("info ")) {
        const raw = parseInfo(l, this.stmBlack);
        if (raw) {
          // A new search emits depth 1 first; deeper lines before it are old-search wind-down.
          if (raw.depth === 1) this.settled = true;
          if (this.settled) {
            this.lines.set(raw.multipv, this.toLine(raw));
            this.dirty = true;
          }
        }
      } else if (l.startsWith("bestmove")) {
        this.flush();
      }
    }
  }

  private toLine(raw: RawInfo): EvalLine {
    return {
      multipv: raw.multipv,
      depth: raw.depth,
      scoreCp: raw.scoreCp,
      scoreMate: raw.scoreMate,
      wdl: raw.wdl,
      nodes: raw.nodes,
      timeMs: raw.timeMs,
      tbHit: raw.tbHits > 0,
      pvUci: raw.pvUci,
      pvSan: this.currentFen ? pvToSan(this.currentFen, raw.pvUci) : [],
    };
  }

  // Per-FEN best lines so revisited positions show their old depth at once.
  private cache = new Map<string, Map<number, EvalLine>>();

  private flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    let inner = this.cache.get(this.currentFen);
    if (!inner) {
      inner = new Map();
      this.cache.set(this.currentFen, inner);
      // ponytail: fixed cap, oldest evicted first; 500 positions covers several games
      if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value as string);
    }
    mergeLines(inner, [...this.lines.values()]);
    this.emit("lines", this.sorted(inner));
  }

  private sorted(inner: Map<number, EvalLine>): EvalLine[] {
    return [...inner.values()].sort((a, b) => a.multipv - b.multipv);
  }
}