import { useState } from "react";
import { observer } from "mobx-react-lite";
import { store } from "../store";

export const LinkBar = observer(function LinkBar() {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="linkbar"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!store.link.trim()) return;
        setBusy(true);
        await store.openLink();
        setBusy(false);
      }}
    >
      <input
        value={store.link}
        onChange={(e) => store.setLink(e.target.value)}
        placeholder="Paste a Lichess game or broadcast link"
        spellCheck={false}
      />
      <button type="submit" disabled={busy || !store.link.trim()}>
        {busy ? "Opening…" : "Open"}
      </button>
    </form>
  );
});