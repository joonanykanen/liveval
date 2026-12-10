import { observer } from "mobx-react-lite";
import { store } from "../store";

export const GamePicker = observer(function GamePicker() {
  if (store.games.length < 2) return null;
  return (
    <select
      value={store.current?.gameId ?? ""}
      onChange={(e) => store.selectGame(e.target.value)}
      className="gamepicker"
    >
      {store.games.map((g) => (
        <option key={g.gameId} value={g.gameId}>
          {g.white} – {g.black} {g.live ? "● live" : g.result}
        </option>
      ))}
    </select>
  );
});