export interface MoveInfo {
  san: string;
  uci: string;
  clockMs?: number;
}

export interface GameSnapshot {
  gameId: string;
  white: string;
  black: string;
  variant: string;
  result: string;
  moves: MoveInfo[];
  live: boolean;
}

export interface GameInfo {
  gameId: string;
  white: string;
  black: string;
  result: string;
  live: boolean;
}

export interface EvalLine {
  multipv: number;
  depth: number;
  scoreCp?: number;
  scoreMate?: number;
  wdl?: [number, number, number];
  nodes: number;
  timeMs: number;
  tbHit: boolean;
  pvUci: string[];
  pvSan: string[];
}

export interface WdlBadge {
  fen: string;
  category: string;
  dtz: number | null;
}

export interface AnalysisOpts {
  multiPV: number;
  threads: number;
  hashMB: number;
}

export interface AppConfig {
  enginePath: string;
  syzygyPath: string;
  threads: number;
  hashMB: number;
  multiPV: number;
}

export interface OpenLinkResult {
  ok: boolean;
  error?: string;
}