import { useEffect, useRef } from "react";
import { observer } from "mobx-react-lite";
import { store } from "../store";

function fmtClock(ms?: number): string {
  if (ms === undefined) return "";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export const MoveList = observer(function MoveList() {
  const g = store.current;
  const cur = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    cur.current?.scrollIntoView({ block: "nearest" });
  }, [store.viewed, g?.moves.length]);

  if (!g) return <div className="movelist empty">No game loaded</div>;

  const rows = [];
  for (let i = 0; i < g.moves.length; i += 2) {
    const w = g.moves[i];
    const b = g.moves[i + 1];
    rows.push(
      <div className="movelist-row" key={i}>
        <span className="num">{i / 2 + 1}.</span>
        <span
          className={i === store.viewed - 1 ? "mv current" : "mv"}
          ref={i === store.viewed - 1 ? cur : undefined}
          onClick={() => store.jump(i + 1)}
        >
          {w.san}
          {w.clockMs !== undefined && <em>{fmtClock(w.clockMs)}</em>}
        </span>
        {b ? (
          <span
            className={i + 1 === store.viewed - 1 ? "mv current" : "mv"}
            ref={i + 1 === store.viewed - 1 ? cur : undefined}
            onClick={() => store.jump(i + 2)}
          >
            {b.san}
            {b.clockMs !== undefined && <em>{fmtClock(b.clockMs)}</em>}
          </span>
        ) : (
          <span className="mv" />
        )}
      </div>,
    );
  }

  return (
    <div className="movelist">
      <div className="movelist-head">
        {g.white} vs {g.black}
        {g.live ? <span className="live">● live</span> : <span>{g.result}</span>}
      </div>
      {rows}
    </div>
  );
});