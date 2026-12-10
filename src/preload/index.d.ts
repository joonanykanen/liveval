import type {
  AnalysisOpts,
  AppConfig,
  EvalLine,
  GameInfo,
  GameSnapshot,
  OpenLinkResult,
  WdlBadge,
} from "../shared/types";

declare global {
  interface Window {
    api: {
      openLink(url: string): Promise<OpenLinkResult>;
      getConfig(): Promise<AppConfig>;
      selectGame(gameId: string): void;
      analyze(fen: string, moves: string[]): void;
      setAnalysis(opts: AnalysisOpts): void;
      setConfig(cfg: { enginePath?: string; syzygyPath?: string }): Promise<AppConfig>;
      setFollow(live: boolean): void;
      onGame(cb: (g: GameSnapshot | null) => void): () => void;
      onGames(cb: (gs: GameInfo[]) => void): () => void;
      onLines(cb: (ls: EvalLine[]) => void): () => void;
      onWdl(cb: (w: WdlBadge | null) => void): () => void;
      onNotice(cb: (m: string | null) => void): () => void;
      onEngineName(cb: (n: string) => void): () => void;
      onEngineError(cb: (m: string) => void): () => void;
    };
  }
}

export {};