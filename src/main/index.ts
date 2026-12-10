import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join } from "node:path";
import { Chess } from "chess.js";
import { loadConfig, saveConfig } from "./config.ts";
import { Stockfish } from "./engine/stockfish.ts";
import { lookupWdl } from "./engine/tablebase.ts";
import { parseLink } from "./lichess/links.ts";
import {
  SingleGameState,
  snapshotFromPgn,
  streamBroadcastRound,
  streamGame,
  UA,
  type GameStreamMsg,
} from "./lichess/stream.ts";
import type {
  AnalysisOpts,
  AppConfig,
  EvalLine,
  GameInfo,
  GameSnapshot,
  OpenLinkResult,
  WdlBadge,
} from "../shared/types";

const FEN_RE = /^[rnbqkpRNBQKP1-8/]+ [wb] [KQkq-]{1,4} (-|[a-h][36]) \d+ \d+$/;
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

let win: BrowserWindow | null = null;
let cfg = loadConfig();
let engine: Stockfish | null = null;
let engineFails = 0;
let restartTimer: NodeJS.Timeout | null = null;

const games = new Map<string, GameSnapshot>();
let currentGameId: string | null = null;
let pendingGameId: string | null = null;
let follow = true;
let lastAnalyzedMoves = -1;
let streamAbort: AbortController | null = null;

function send(channel: string, payload: unknown): void {
  win?.webContents.send(channel, payload);
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, "../renderer/index.html"));
  win.on("closed", () => {
    win = null;
  });
}

function startEngine(): void {
  engine?.kill();
  if (restartTimer) clearTimeout(restartTimer);
  const sf = new Stockfish();
  engine = sf;
  sf.on("ready", () => {
    engineFails = 0;
    send("notice", null);
    send("engineName", sf.engineName);
    // Re-push the followed position after a restart or a link opened pre-handshake.
    const g = currentGameId ? games.get(currentGameId) : null;
    if (g && follow) analyzeCurrent(g);
  });
  sf.on("lines", (lines: EvalLine[]) => send("lines", lines));
  sf.on("error", (err: Error) => {
    send("engineError", err.message);
    scheduleEngineRestart(sf);
  });
  sf.on("exit", (code: number) => {
    send("engineError", `Engine exited (code ${code})`);
    scheduleEngineRestart(sf);
  });
  sf.start(cfg.enginePath, { threads: cfg.threads, hashMB: cfg.hashMB, syzygyPath: cfg.syzygyPath });
}

// Backoff restart so a missing or crashing engine does not lock the app up.
function scheduleEngineRestart(sf: Stockfish): void {
  if (engine !== sf || restartTimer) return;
  const delay = Math.min(1000 * 2 ** engineFails, 30000);
  engineFails += 1;
  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (engine === sf) startEngine();
  }, delay);
}

function positionFen(moves: GameSnapshot["moves"], n: number): string {
  if (n <= 0) return START_FEN;
  const chess = new Chess();
  for (let i = 0; i < n; i++) {
    const m = moves[i];
    try {
      chess.move({
        from: m.uci.slice(0, 2),
        to: m.uci.slice(2, 4),
        promotion: m.uci.length > 4 ? m.uci[4] : undefined,
      });
    } catch {
      break;
    }
  }
  return chess.fen();
}

function analyzeCurrent(g: GameSnapshot): void {
  // Lichess sends the variant key lowercase in stream messages, capitalized in PGN headers.
  if (g.variant.toLowerCase() !== "standard") {
    send("notice", `Variant "${g.variant}" is not supported for analysis`);
    return;
  }
  const fen = positionFen(g.moves, g.moves.length);
  engine?.analyze(fen, cfg.multiPV, g.moves.map((m) => m.uci));
  void lookupWdl(fen).then((b: WdlBadge | null) => {
    if (b && currentGameId === g.gameId) send("wdl", b);
  });
}

// Pushes the selected game to the renderer and re-analyzes when following.
function publishCurrent(): void {
  const gid = currentGameId ?? pendingGameId ?? defaultPick();
  if (!gid) return;
  const g = games.get(gid);
  if (!g) return;
  const switched = currentGameId !== gid;
  if (switched) {
    currentGameId = gid;
    pendingGameId = null;
    lastAnalyzedMoves = -1;
    send("game", g);
    if (follow) scheduleAnalyze(g);
    lastAnalyzedMoves = g.moves.length;
    return;
  }
  send("game", g);
  if (follow && g.moves.length !== lastAnalyzedMoves) {
    lastAnalyzedMoves = g.moves.length;
    scheduleAnalyze(g);
  }
}

function defaultPick(): string | null {
  for (const [gid, g] of games) if (g.live) return gid;
  return games.keys().next().value ?? null;
}

// Reconnects and initial loads replay many moves at once; analyze the tail
// once the burst settles instead of per move.
let analyzeTimer: NodeJS.Timeout | null = null;
let pendingAnalyze: GameSnapshot | null = null;
function scheduleAnalyze(g: GameSnapshot): void {
  pendingAnalyze = g;
  if (analyzeTimer) return;
  analyzeTimer = setTimeout(() => {
    analyzeTimer = null;
    const p = pendingAnalyze;
    pendingAnalyze = null;
    if (p && currentGameId === p.gameId) analyzeCurrent(p);
  }, 300);
}

function emitGameList(): void {
  const list: GameInfo[] = [...games.values()].map((g) => ({
    gameId: g.gameId,
    white: g.white,
    black: g.black,
    result: g.result,
    live: g.live,
  }));
  send("games", list);
}

async function openTarget(raw: string): Promise<OpenLinkResult> {
  let target;
  try {
    target = parseLink(raw);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Bad link" };
  }
  streamAbort?.abort();
  const ac = new AbortController();
  streamAbort = ac;
  games.clear();
  currentGameId = null;
  pendingGameId = null;
  follow = true;
  lastAnalyzedMoves = -1;
  send("games", []);
  send("game", null);
  send("lines", []);
  send("wdl", null);

  if (target.kind === "broadcast") {
    pendingGameId = target.gameId ?? null;
    void streamBroadcastRound(
      target.roundId,
      (round) => {
        const seen = new Set<string>();
        for (const [gid, pgnGame] of round) {
          seen.add(gid);
          const snap = snapshotFromPgn(pgnGame);
          if (snap) games.set(gid, snap);
        }
        for (const gid of [...games.keys()]) if (!seen.has(gid)) games.delete(gid);
        emitGameList();
        publishCurrent();
      },
      ac.signal,
    );
  } else {
    pendingGameId = target.gameId;
    void streamSingleGame(target.gameId, ac.signal);
  }
  return { ok: true };
}

async function streamSingleGame(gameId: string, signal: AbortSignal): Promise<void> {
  const st = new SingleGameState();
  const apply = (snap: GameSnapshot) => {
    snap.gameId = gameId;
    games.set(gameId, snap);
    emitGameList();
    if (!currentGameId && (pendingGameId === gameId || !pendingGameId)) {
      currentGameId = gameId;
      pendingGameId = null;
      lastAnalyzedMoves = -1;
      send("game", snap);
      if (follow) scheduleAnalyze(snap);
      lastAnalyzedMoves = snap.moves.length;
      return;
    }
    if (currentGameId === gameId) {
      send("game", snap);
      if (follow && snap.moves.length !== lastAnalyzedMoves) {
        lastAnalyzedMoves = snap.moves.length;
        scheduleAnalyze(snap);
      }
    }
  };
  const result = await streamGame(gameId, (msg: GameStreamMsg) => apply(st.handle(msg)), signal, () => st.finished);
  if (result === "notfound") {
    send("notice", "Lichess has no per-game data for this id. Broadcast games only work via a broadcast link.");
    return;
  }
  // Finished games may only send the description; fall back to the export PGN.
  if (!games.get(gameId)?.moves.length) await fetchExport(gameId, signal);
}

async function fetchExport(gameId: string, signal: AbortSignal): Promise<void> {
  try {
    const res = await fetch(`https://lichess.org/game/export/${gameId}`, {
      headers: { Accept: "application/x-chess-pgn", "User-Agent": UA },
      signal,
    });
    if (!res.ok) return;
    const snap = snapshotFromPgn({ pgn: await res.text(), complete: true, gameId });
    if (!snap) return;
    snap.gameId = gameId;
    games.set(gameId, snap);
    emitGameList();
    if (currentGameId === gameId) {
      send("game", snap);
      if (follow) analyzeCurrent(snap);
    }
  } catch {
    // stream fallback is best-effort
  }
}

function safePath(p: unknown): string | null {
  if (typeof p !== "string" || /[\r\n\0]/.test(p)) return null;
  return p;
}

function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : dflt;
  return Math.min(Math.max(n, min), max);
}

ipcMain.handle("openLink", (_e, url: string) => openTarget(url));
ipcMain.handle("getConfig", () => cfg);
ipcMain.handle("setConfig", async (_e, patch: { enginePath?: string; syzygyPath?: string }) => {
  const prevPath = cfg.enginePath;
  if (patch.enginePath !== undefined) {
    const p = safePath(patch.enginePath);
    if (p === null) return cfg;
    cfg.enginePath = p;
  }
  if (patch.syzygyPath !== undefined) {
    const p = safePath(patch.syzygyPath);
    if (p === null) return cfg;
    cfg.syzygyPath = p;
    engine?.setSyzygyPath(p);
  }
  saveConfig(cfg);
  // Engine binaries cannot be swapped in-process; restart to apply a new path.
  if (cfg.enginePath !== prevPath) startEngine();
  return cfg;
});
ipcMain.on("selectGame", (_e, gameId: string) => {
  if (typeof gameId !== "string" || !games.has(gameId)) return;
  currentGameId = gameId;
  pendingGameId = null;
  lastAnalyzedMoves = -1;
  const g = games.get(gameId)!;
  send("game", g);
  if (follow) scheduleAnalyze(g);
  lastAnalyzedMoves = g.moves.length;
});
ipcMain.on("analyze", (_e, fen: string, moves: unknown) => {
  if (typeof fen !== "string" || !FEN_RE.test(fen)) return;
  const moveList = Array.isArray(moves) ? moves.filter((m): m is string => typeof m === "string") : [];
  engine?.analyze(fen, cfg.multiPV, moveList);
  void lookupWdl(fen).then((b: WdlBadge | null) => {
    if (b) send("wdl", b);
  });
});
ipcMain.on("setAnalysis", (_e, o: AnalysisOpts) => {
  if (!o || typeof o !== "object") return;
  cfg.multiPV = clampInt(o.multiPV, 1, 5, cfg.multiPV);
  cfg.threads = clampInt(o.threads, 1, 64, cfg.threads);
  cfg.hashMB = clampInt(o.hashMB, 16, 4096, cfg.hashMB);
  saveConfig(cfg);
  engine?.setAnalysis({ threads: cfg.threads, hashMB: cfg.hashMB });
});
ipcMain.on("setFollow", (_e, live: boolean) => {
  if (typeof live === "boolean") follow = live;
});

void app.whenReady().then(() => {
  createWindow();
  startEngine();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  streamAbort?.abort();
  engine?.kill();
  if (process.platform !== "darwin") app.quit();
});