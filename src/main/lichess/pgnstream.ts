export interface PgnGame {
  pgn: string;
  complete: boolean;
  gameId?: string;
}

const RESULT_STANDALONE = /^(1-0|0-1|1\/2-1\/2|\*)\s*$/;
const RESULT_TRAILING = /(1-0|0-1|1\/2-1\/2|\*)\s*$/;
const ID_RE = /^[A-Za-z0-9]{8}$/;

// Broadcast PGNs carry [GameURL] with the game id as the last path segment;
// regular exports carry [GameId].
export function gameIdOf(pgn: string): string | undefined {
  const url = pgn.match(/\[GameURL "([^"]+)"/)?.[1];
  if (url) {
    const seg = url.split("/").filter(Boolean).pop() ?? "";
    if (ID_RE.test(seg)) return seg;
  }
  return pgn.match(/\[GameId "([^"]+)"/)?.[1];
}

// Splits a PGN buffer into complete games; the trailing partial game stays in `rest`.
export function splitPgn(buffer: string): { games: PgnGame[]; rest: string } {
  const games: PgnGame[] = [];
  const lines = buffer.split("\n");
  let cur: string[] = [];
  let complete = false;
  let inMovetext = false;

  const flush = (done: boolean) => {
    if (cur.length) {
      const pgn = cur.join("\n").trim() + "\n";
      games.push({ pgn, complete: done, gameId: gameIdOf(pgn) });
    }
    cur = [];
    complete = false;
    inMovetext = false;
  };

  for (const line of lines) {
    if (line.startsWith("[Event ")) {
      if (cur.length) flush(complete);
      cur = [line];
      inMovetext = false;
      continue;
    }
    if (!cur.length) continue;
    cur.push(line);
    if (line.startsWith("[")) continue;
    const t = line.trim();
    if (!t) continue;
    inMovetext = true;
    if (RESULT_STANDALONE.test(t) || RESULT_TRAILING.test(t)) complete = true;
  }

  if (cur.length && complete) flush(true);
  return { games, rest: cur.join("\n") };
}