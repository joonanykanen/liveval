// chessground 9.x does not export Api/Config/DrawShape from its root types.
// Ambient declaration covering the surface this app uses.
declare module "chessground" {
  export interface DrawShape {
    orig?: string;
    dest?: string;
    brush?: string;
    size?: string;
    style?: Record<string, string>;
  }

  export interface Config {
    fen?: string;
    coordinates?: boolean;
    viewOnly?: boolean;
    animation?: { enabled?: boolean; duration?: number };
    highlight?: { lastMove?: boolean; check?: boolean };
    lastMove?: [string, string];
    drawable?: { enabled?: boolean; autoShapes?: DrawShape[] };
    [key: string]: unknown;
  }

  export interface Api {
    set(config: Partial<Config>): void;
    destroy(): void;
  }

  export function Chessground(el: HTMLElement, config?: Config): Api;
}