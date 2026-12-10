import { observer } from "mobx-react-lite";
import { store } from "../store";

export const Settings = observer(function Settings() {
  return (
    <details className="settings">
      <summary>Settings</summary>
      <label>
        Engine path
        <input value={store.enginePath} onChange={(e) => (store.enginePath = e.target.value)} />
      </label>
      <label>
        Syzygy path
        <input
          value={store.syzygyPath}
          placeholder="folder with 5-man RTWEB or .rtbw files"
          onChange={(e) => (store.syzygyPath = e.target.value)}
        />
      </label>
      <label>
        Threads
        <input
          type="number"
          min={1}
          max={64}
          value={store.threads}
          onChange={(e) => store.setThreads(Number(e.target.value))}
        />
      </label>
      <label>
        Hash MB
        <input
          type="number"
          min={16}
          max={4096}
          step={16}
          value={store.hashMB}
          onChange={(e) => store.setHashMB(Number(e.target.value))}
        />
      </label>
      <button onClick={() => void store.saveEngineConfig()}>Save paths</button>
    </details>
  );
});