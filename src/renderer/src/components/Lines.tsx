import { observer } from "mobx-react-lite";
import { store } from "../store";
import type { EvalLine } from "../../../shared/types";

function fmtScore(l: EvalLine): string {
  if (l.scoreMate !== undefined) return l.scoreMate > 0 ? `+M${l.scoreMate}` : `-M${-l.scoreMate}`;
  if (l.scoreCp !== undefined) {
    const v = l.scoreCp / 100;
    return v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2);
  }
  return "…";
}

const WDL_LABEL: Record<string, string> = {
  win: "TB win",
  loss: "TB loss",
  draw: "TB draw",
  maybe: "TB?",
  "cursed-win": "cursed win",
  unknown: "unknown",
};

export const Lines = observer(function Lines() {
  const g = store.current;
  const sideToMove = store.fen.split(" ")[1] as string;
  const moveNum = Math.floor(store.viewed / 2) + 1;
  const prefix = sideToMove === "w" ? `${moveNum}.` : `${moveNum}...`;
  const best = store.lines[0] ?? null;

  return (
    <div className="lines">
      <div className="lines-head">
        <span>{store.engineName || "Stockfish"}</span>
        {store.wdl && store.wdl.category !== "unknown" && (
          <span className={`wdl wdl-${store.wdl.category.replace(/[^a-z-]/g, "")}`}>
            {WDL_LABEL[store.wdl.category] ?? store.wdl.category}
            {store.wdl.dtz !== null && ` DTZ ${store.wdl.dtz > 0 ? "+" : ""}${store.wdl.dtz}`}
          </span>
        )}
      </div>
      {store.lines.length === 0 && <div className="lines-empty">No analysis</div>}
      {store.lines.map((l) => {
        const previewing = store.previewMpv === l.multipv;
        return (
          <div
            key={l.multipv}
            className={previewing ? "line previewing" : "line"}
            onClick={() => store.setPreview(previewing ? null : l)}
          >
            <span className="line-score">{fmtScore(l)}</span>
            <span className="line-meta">
              d{l.depth}
              {l.tbHit && <span className="tb" title="Tablebase hit">TB</span>}
            </span>
            <span className="line-pv">
              {prefix} {l.pvSan.slice(0, 10).join(" ")}
            </span>
          </div>
        );
      })}
      {best && (
        <div className="lines-foot">
          {best.nodes >= 1e9 ? `${(best.nodes / 1e9).toFixed(2)}G` : `${(best.nodes / 1e6).toFixed(1)}M`} nodes ·{" "}
          {(best.timeMs / 1000).toFixed(1)}s
          {best.timeMs > 0 && ` · ${(best.nodes / best.timeMs / 1e3).toFixed(1)}Mn/s`}
        </div>
      )}
    </div>
  );
});