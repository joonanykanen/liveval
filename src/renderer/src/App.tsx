import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { store } from "./store";
import { Board } from "./components/Board";
import { EvalBar } from "./components/EvalBar";
import { GamePicker } from "./components/GamePicker";
import { Lines } from "./components/Lines";
import { LinkBar } from "./components/LinkBar";
import { MoveList } from "./components/MoveList";
import { Settings } from "./components/Settings";
import type { DrawShape } from "chessground";
import { arrowLines } from "../../shared/arrows";

function pvShapes(pv: string[] | null, brush = "green"): DrawShape[] {
  if (!pv) return [];
  return pv.slice(0, 8).map((uci) => ({
    orig: uci.slice(0, 2),
    dest: uci.slice(2, 4),
    brush,
  }));
}

export const App = observer(function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") store.jump(store.viewed + 1);
      else if (e.key === "ArrowLeft") store.jump(store.viewed - 1);
      else if (e.key === "End") store.goTail();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Default view shows the best move solid and near-ties pale; clicking a line previews its full chain.
  const shapes = store.previewUci
    ? pvShapes(store.previewUci)
    : arrowLines(store.lines).flatMap((l, i) => pvShapes(l.pvUci.slice(0, 1), i === 0 ? "green" : "paleGreen"));

  return (
    <div className="app">
      <header>
        <LinkBar />
        <GamePicker />
        {store.follow && store.current?.live && <span className="followhint">following live (Lichess delays ~3 moves)</span>}
      </header>
      {store.engineError && <div className="banner error">Engine: {store.engineError}</div>}
      {store.notice && <div className="banner">{store.notice}</div>}
      <main>
        <section className="boardcol">
          <div className="boardrow">
            <EvalBar />
            <Board fen={store.fen} lastMove={store.lastMove} shapes={shapes} />
          </div>
          <div className="controls">
            <button onClick={() => store.jump(store.viewed - 1)}>←</button>
            <button onClick={() => store.goTail()}>Tail</button>
            <button onClick={() => store.jump(store.viewed + 1)}>→</button>
            <label className="mpv">
              Lines
              <select value={store.multiPV} onChange={(e) => store.setMultiPV(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
        <section className="sidecol">
          <Lines />
          <MoveList />
          <Settings />
        </section>
      </main>
    </div>
  );
});