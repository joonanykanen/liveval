import { contextBridge, ipcRenderer } from "electron";

function sub<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld("api", {
  openLink: (url: string) => ipcRenderer.invoke("openLink", url),
  getConfig: () => ipcRenderer.invoke("getConfig"),
  selectGame: (gameId: string) => ipcRenderer.send("selectGame", gameId),
  analyze: (fen: string, moves: string[]) => ipcRenderer.send("analyze", fen, moves),
  setAnalysis: (opts: unknown) => ipcRenderer.send("setAnalysis", opts),
  setConfig: (cfg: unknown) => ipcRenderer.invoke("setConfig", cfg),
  setFollow: (live: boolean) => ipcRenderer.send("setFollow", live),
  onGame: (cb: (g: unknown) => void) => sub("game", cb),
  onGames: (cb: (gs: unknown) => void) => sub("games", cb),
  onLines: (cb: (ls: unknown) => void) => sub("lines", cb),
  onWdl: (cb: (w: unknown) => void) => sub("wdl", cb),
  onNotice: (cb: (m: unknown) => void) => sub("notice", cb),
  onEngineName: (cb: (n: unknown) => void) => sub("engineName", cb),
  onEngineError: (cb: (m: unknown) => void) => sub("engineError", cb),
});