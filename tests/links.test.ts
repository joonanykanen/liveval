import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLink } from "../src/main/lichess/links.ts";

test("bare game id", () => {
  assert.deepEqual(parseLink("Ko5vizYc"), { kind: "game", gameId: "Ko5vizYc" });
});

test("broadcast round and game links", () => {
  assert.deepEqual(
    parseLink("https://lichess.org/broadcast/fide-world-chess-championship-2026/game-13/S4C6oJ1k"),
    { kind: "broadcast", roundId: "S4C6oJ1k", gameId: undefined },
  );
  assert.deepEqual(parseLink("https://lichess.org/broadcast/tour/game-1/S4C6oJ1k/KZhwFyVX"), {
    kind: "broadcast",
    roundId: "S4C6oJ1k",
    gameId: "KZhwFyVX",
  });
});

test("game, export, and short links", () => {
  assert.deepEqual(parseLink("https://lichess.org/game/Ko5vizYc"), { kind: "game", gameId: "Ko5vizYc" });
  assert.deepEqual(parseLink("https://lichess.org/game/export/Ko5vizYc"), { kind: "game", gameId: "Ko5vizYc" });
  assert.deepEqual(parseLink("https://lichess.org/Ko5vizYc"), { kind: "game", gameId: "Ko5vizYc" });
});

test("long game ids resolve by their 8-char prefix", () => {
  assert.deepEqual(parseLink("https://lichess.org/game/qUckPHAjfcrr"), { kind: "game", gameId: "qUckPHAj" });
  assert.deepEqual(parseLink("https://lichess.org/qUckPHAjfcrr"), { kind: "game", gameId: "qUckPHAj" });
});

test("rejects foreign, non-game, and malformed links", () => {
  const bad = [
    "training",
    "not a link",
    "https://chess.com/game/Ko5vizYc",
    "https://lichess.org/@/user",
    "https://lichess.org/training/x",
    "https://lichess.org/broadcast/too-short",
  ];
  for (const b of bad) assert.throws(() => parseLink(b), b);
});