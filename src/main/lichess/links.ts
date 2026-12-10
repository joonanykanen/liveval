export type Target =
  | { kind: "broadcast"; roundId: string; gameId?: string }
  | { kind: "game"; gameId: string };

const ID = /^[A-Za-z0-9]{8}$/;
// Lichess resolves game ids longer than 8 chars by their first 8 chars.
const GAME_ID = /^[A-Za-z0-9]{8,}$/;

// Paths that are 8 alphanumeric chars but not games.
const NON_GAME = new Set(["training"]);

export function parseLink(raw: string): Target {
  const s = raw.trim();
  if (GAME_ID.test(s)) {
    const id = s.slice(0, 8);
    if (NON_GAME.has(id.toLowerCase())) throw new Error("Not a Lichess game or broadcast link");
    return { kind: "game", gameId: id };
  }

  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new Error("Not a Lichess link");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only http(s) links are supported");
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host !== "lichess.org") {
    throw new Error("Not a lichess.org link");
  }

  const parts = url.pathname.split("/").filter(Boolean);

  if (parts[0] === "broadcast") {
    if (parts.length < 4 || !ID.test(parts[3])) {
      throw new Error("Bad broadcast link");
    }
    const gameId = parts.length > 4 && ID.test(parts[4]) ? parts[4] : undefined;
    return { kind: "broadcast", roundId: parts[3], gameId };
  }

  if (parts[0] === "game") {
    const id = parts[1] === "export" ? parts[2] : parts[1];
    if (!id || !GAME_ID.test(id)) {
      throw new Error("Bad game link");
    }
    return { kind: "game", gameId: id.slice(0, 8) };
  }

  if (parts.length === 1 && GAME_ID.test(parts[0]) && !NON_GAME.has(parts[0].slice(0, 8).toLowerCase())) {
    return { kind: "game", gameId: parts[0].slice(0, 8) };
  }

  throw new Error("Not a Lichess game or broadcast link");
}