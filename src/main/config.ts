import { app } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cpus } from "node:os";
import type { AppConfig } from "../shared/types";

const FILE = "config.json";

export function configPath(): string {
  return join(app.getPath("userData"), FILE);
}

function defaults(): AppConfig {
  return {
    enginePath: "stockfish",
    syzygyPath: "",
    threads: Math.min(cpus().length, 8),
    hashMB: 1024,
    multiPV: 3,
  };
}

export function loadConfig(): AppConfig {
  const d = defaults();
  try {
    const raw = JSON.parse(readFileSync(configPath(), "utf8")) as Partial<AppConfig>;
    return {
      enginePath: typeof raw.enginePath === "string" && raw.enginePath ? raw.enginePath : d.enginePath,
      syzygyPath: typeof raw.syzygyPath === "string" ? raw.syzygyPath : d.syzygyPath,
      threads: clampInt(raw.threads, 1, 64, d.threads),
      hashMB: clampInt(raw.hashMB, 16, 4096, d.hashMB),
      multiPV: clampInt(raw.multiPV, 1, 5, d.multiPV),
    };
  } catch {
    return d;
  }
}

export function saveConfig(cfg: AppConfig): void {
  try {
    const dir = app.getPath("userData");
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(configPath(), JSON.stringify(cfg, null, 2));
  } catch {
    // config persistence is best-effort
  }
}

function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : dflt;
  return Math.min(Math.max(n, min), max);
}