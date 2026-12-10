import { useEffect, useRef } from "react";
import { Chessground } from "chessground";
import type { Api, Config, DrawShape } from "chessground";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css";
import "chessground/assets/chessground.cburnett.css";

interface Props {
  fen: string;
  lastMove: [string, string] | null;
  shapes: DrawShape[];
}

export function Board({ fen, lastMove, shapes }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const config: Config = {
      fen,
      coordinates: true,
      viewOnly: true,
      animation: { enabled: true, duration: 150 },
      highlight: { lastMove: true, check: true },
      lastMove: lastMove ?? undefined,
      drawable: { enabled: true, autoShapes: shapes },
    };
    api.current = Chessground(el.current, config);
    return () => {
      api.current?.destroy();
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.set({
      fen,
      lastMove: lastMove ?? undefined,
      drawable: { enabled: true, autoShapes: shapes },
    });
  }, [fen, lastMove, shapes]);

  return <div ref={el} className="board" />;
}