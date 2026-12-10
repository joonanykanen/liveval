import { observer } from "mobx-react-lite";
import { store } from "../store";
import type { EvalLine } from "../../../shared/types";

export const EvalBar = observer(function EvalBar() {
  const line: EvalLine | null = store.lines[0] ?? null;
  let pct = 50;
  if (line) {
    if (line.scoreMate !== undefined) pct = line.scoreMate > 0 ? 100 : 0;
    else if (line.scoreCp !== undefined) pct = 50 + 50 * Math.tanh(line.scoreCp / 300);
  }
  return (
    <div className="evalbar" title="White advantage">
      <div className="evalbar-black" style={{ height: `${100 - pct}%` }} />
      <div className="evalbar-white" style={{ height: `${pct}%` }} />
    </div>
  );
});