import { Chess } from "chess.js";
import { splitPgn, type PgnGame } from "./pgnstream.ts";
import type { GameSnapshot, MoveInfo } from "../../shared/types";

export const UA = "liveval/0.1 (personal chess analysis app)";

export function parseHeaders(pgn: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of pgn.matchAll(/^\[(\w+) "([^"]*)"\]/gm)) out[m[1]] = m[2];
  return out;
}

// Broadcast clocks arrive as `{ [%clk 1:59:58] }` comments.
function clocksOf(pgn: string): number[] {
  const out: number[] = [];
  for (const m of pgn.matchAll(/\[%clk\s*(\d+):(\d+):(\d+)/g)) {
    out.push(Number(m[1]) * 3600000 + Number(m[2]) * 60000 + Number(m[3]) * 1000);
  }
  return out;
}

export function snapshotFromPgn(g: PgnGame): GameSnapshot | null {
  const headers = parseHeaders(g.pgn);
  const chess = new Chess();
  try {
    chess.loadPgn(g.pgn);
  } catch {
    return null;
  }
  const clocks = clocksOf(g.pgn);
  const moves: MoveInfo[] = chess.history({ verbose: true }).map((h, i) => ({
    san: h.san,
    uci: h.from + h.to + (h.promotion ?? ""),
    clockMs: clocks[i],
  }));
  const result = headers["Result"] ?? "*";
  return {
    gameId: g.gameId ?? "",
    white: headers["White"] ?? "?",
    black: headers["Black"] ?? "?",
    variant: headers["Variant"] ?? "Standard",
    result,
    moves,
    live: result === "*" || result === "",
  };
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  });
}

// Streams a broadcast round; the callback receives the full game map on every update.
export async function streamBroadcastRound(
  roundId: string,
  onUpdate: (games: Map<string, PgnGame>) => void,
  signal: AbortSignal,
): Promise<void> {
  const url = `https://lichess.org/api/stream/broadcast/round/${roundId}.pgn?clocks=1&comments=0`;
  let backoff = 1000;
  while (!signal.aborted) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      backoff = 1000;
      const games = new Map<string, PgnGame>();
      let rest = "";
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        rest += decoder.decode(value, { stream: true });
        const parsed = splitPgn(rest);
        rest = parsed.rest;
        for (const g of parsed.games) if (g.gameId) games.set(g.gameId, g);
        onUpdate(games);
      }
    } catch {
      if (signal.aborted) return;
    }
    await delay(backoff, signal);
    backoff = Math.min(backoff * 2, 30000);
  }
}

export interface GameStreamMsg {
  id?: string;
  variant?: { key?: string };
  players?: {
    white?: { user?: { name?: string } };
    black?: { user?: { name?: string } };
  };
  fen?: string;
  lm?: string;
  wc?: number;
  bc?: number;
  // Set only on the trailing message of a finished game.
  turns?: number;
  status?: unknown;
  winner?: string;
}

// Replays the NDJSON game stream into snapshots. Each connection replays the
// full game after its description; live games lag ~3 moves by design.
export class SingleGameState {
  white = "?";
  black = "?";
  variant = "Standard";
  gameId = "";
  finished = false;

  private chess: Chess | null = null;
  private moves: MoveInfo[] = [];
  private started = false;
  private result = "*";

  handle(msg: GameStreamMsg): GameSnapshot {
    if (msg.id) this.gameId = msg.id;
    if (msg.turns !== undefined || msg.status !== undefined || msg.winner !== undefined) {
      this.finished = true;
      if (msg.winner === "white") this.result = "1-0";
      else if (msg.winner === "black") this.result = "0-1";
      else if (msg.winner === "draw") this.result = "1/2-1/2";
      return this.snapshot();
    }
    if (msg.fen === undefined) {
      // Leading description; a reconnect restarts the replay, so reset state.
      if (msg.players) {
        this.white = msg.players.white?.user?.name ?? "?";
        this.black = msg.players.black?.user?.name ?? "?";
      }
      if (msg.variant?.key) this.variant = msg.variant.key;
      this.chess = new Chess();
      this.moves = [];
      this.started = true;
      this.finished = false;
      this.result = "*";
      return this.snapshot();
    }
    if (!this.started) {
      this.chess = new Chess();
      this.started = true;
      this.moves = [];
    }
    if (msg.lm && this.chess) {
      const side = this.chess.turn();
      try {
        const m = this.chess.move({
          from: msg.lm.slice(0, 2),
          to: msg.lm.slice(2, 4),
          promotion: msg.lm.length > 4 ? msg.lm[4] : undefined,
        });
        const secs = side === "w" ? msg.wc : msg.bc;
        this.moves.push({ san: m.san, uci: msg.lm, clockMs: secs !== undefined ? secs * 1000 : undefined });
      } catch {
        this.chess.load(msg.fen);
      }
    } else if (this.chess) {
      this.chess.load(msg.fen);
    }
    return this.snapshot();
  }

  snapshot(): GameSnapshot {
    return {
      gameId: this.gameId,
      white: this.white,
      black: this.black,
      variant: this.variant,
      result: this.result,
      moves: this.moves,
      live: !this.finished,
    };
  }
}

export type StreamResult = "done" | "aborted" | "notfound";

export async function streamGame(
  gameId: string,
  onMsg: (msg: GameStreamMsg) => void,
  signal: AbortSignal,
  isDone: () => boolean = () => false,
): Promise<StreamResult> {
  const url = `https://lichess.org/api/stream/game/${gameId}`;
  let backoff = 1000;
  while (!signal.aborted && !isDone()) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal });
      // 404 is permanent: broadcast games have no per-game stream.
      if (res.status === 404) return "notfound";
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      backoff = 1000;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) {
            try {
              onMsg(JSON.parse(line));
            } catch {
              // skip malformed line
            }
          }
          nl = buf.indexOf("\n");
        }
      }
    } catch {
      if (signal.aborted || isDone()) break;
    }
    await delay(backoff, signal);
    backoff = Math.min(backoff * 2, 30000);
  }
  return signal.aborted ? "aborted" : "done";
}