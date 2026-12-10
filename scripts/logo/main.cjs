const { app, BrowserWindow } = require("electron");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");

const SQ = 512;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: SQ * 8,
    height: SQ * 8,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true },
  });
  await win.loadFile(path.join(__dirname, "logo.html"));
  // Offscreen paints lag the first frame; give CSS and chessground a beat.
  await new Promise((r) => setTimeout(r, 800));
  // Crop files c-d, ranks 5-6: king c5, arrow head d6.
  const png = await win.webContents.capturePage({
    x: 2 * SQ,
    y: 2 * SQ,
    width: 2 * SQ,
    height: 2 * SQ,
  });
  await writeFile(path.join(__dirname, "..", "..", "assets", "logo-mark.png"), png.toPNG());
  // Banner: canvas-composed mark plus wordmark, PNG keeps corner alpha.
  await win.loadFile(path.join(__dirname, "banner.html"));
  await new Promise((r) => setTimeout(r, 300));
  const banner = await win.webContents.executeJavaScript("window.__banner");
  await writeFile(
    path.join(__dirname, "..", "..", "assets", "logo-banner.png"),
    Buffer.from(banner.split(",")[1], "base64"),
  );
  app.exit(0);
});