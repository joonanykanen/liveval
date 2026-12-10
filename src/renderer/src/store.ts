import { makeAutoObservable, runInAction } from "mobx";
import { Chess } from "chess.js";
import type { EvalLine, GameInfo, GameSnapshot, WdlBadge } from "../../shared/types";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

class Store {
  link = "";
  games: GameInfo[] = [];
  current: GameSnapshot | null = null;
  viewed = 0;
  follow = true;
  lines: EvalLine[] = [];
  wdl: WdlBadge | null = null;
  previewUci: string[] | null = null;
  previewMpv: number | null = null;
  multiPV = 3;
  threads = 4;
  hashMB = 1024;
  enginePath = "stockfish";
  engineName = "";
  syzygyPath = "";
  engineError: string | null = null;
  notice: string | null = null;

  private fenCache: { g: GameSnapshot | null; n: number; fen: string } | null = null;

  constructor() {
    makeAutoObservable(this);
    const api = window.api;
    api.onGame((g) =>
      runInAction(() => {
        const switched = (this.current?.gameId ?? null) !== (g?.gameId ?? null);
        this.current = g;
        this.wdl = null;
        this.lines = [];
        this.previewUci = null;
        this.previewMpv = null;
        this.viewed = g ? g.moves.length : 0;
        if (switched) {
          if (this.follow && g) this.analyze();
        }
      }),
    );
    api.onGames((gs) => runInAction(() => (this.games = gs)));
    api.onLines((ls) => runInAction(() => (this.lines = ls)));
    api.onWdl((w) => runInAction(() => (this.wdl = w)));
    api.onNotice((m) => runInAction(() => (this.notice = m)));
    api.onEngineName((n) => runInAction(() => (this.engineName = n)));
    api.onEngineError((m) => runInAction(() => (this.engineError = m)));
    void api.getConfig().then((c) =>
      runInAction(() => {
        this.multiPV = c.multiPV;
        this.threads = c.threads;
        this.hashMB = c.hashMB;
        this.enginePath = c.enginePath;
        this.syzygyPath = c.syzygyPath;
      }),
    );
  }

  get fen(): string {
    const g = this.current;
    if (!g) return START_FEN;
    const hit = this.fenCache;
    if (hit && hit.g === g && hit.n === this.viewed) return hit.fen;
    const chess = new Chess();
    for (let i = 0; i < this.viewed; i++) {
      const m = g.moves[i];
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
    const fen = chess.fen();
    this.fenCache = { g, n: this.viewed, fen };
    return fen;
  }

  get lastMove(): [string, string] | null {
    const g = this.current;
    if (!g || this.viewed === 0) return null;
    const uci = g.moves[this.viewed - 1].uci;
    return [uci.slice(0, 2), uci.slice(2, 4)];
  }

  analyze(): void {
    const g = this.current;
    this.previewUci = null;
    this.previewMpv = null;
    window.api.analyze(this.fen, g ? g.moves.slice(0, this.viewed).map((m) => m.uci) : []);
  }

  setLink(v: string): void {
    this.link = v;
  }

  async openLink(): Promise<void> {
    const r = await window.api.openLink(this.link);
    if (!r.ok) this.notice = r.error ?? "Failed to open link";
  }

  selectGame(gameId: string): void {
    window.api.selectGame(gameId);
  }

  jump(n: number): void {
    const max = this.current?.moves.length ?? 0;
    this.viewed = Math.max(0, Math.min(n, max));
    this.follow = this.viewed === max;
    window.api.setFollow(this.follow);
    this.previewUci = null;
    this.analyze();
  }

  goTail(): void {
    this.jump(this.current?.moves.length ?? 0);
  }

  setPreview(line: EvalLine | null): void {
    this.previewUci = line?.pvUci ?? null;
    this.previewMpv = line?.multipv ?? null;
  }

  setMultiPV(v: number): void {
    this.multiPV = v;
    this.pushAnalysis();
  }

  setThreads(v: number): void {
    this.threads = v;
    this.pushAnalysis();
  }

  setHashMB(v: number): void {
    this.hashMB = v;
    this.pushAnalysis();
  }

  async saveEngineConfig(): Promise<void> {
    const c = await window.api.setConfig({
      enginePath: this.enginePath,
      syzygyPath: this.syzygyPath,
    });
    this.notice = "Settings saved";
    this.engineError = null;
    void c;
  }

  private pushAnalysis(): void {
    window.api.setAnalysis({
      multiPV: this.multiPV,
      threads: this.threads,
      hashMB: this.hashMB,
    });
    this.analyze();
  }
}

export const store = new Store();