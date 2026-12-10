import { test } from "node:test";
import assert from "node:assert/strict";
import { splitPgn, gameIdOf } from "../src/main/lichess/pgnstream.ts";
import { snapshotFromPgn, SingleGameState } from "../src/main/lichess/stream.ts";

function game(gameId: string, result: string, movetext: string): string {
  return [
    `[Event "T"]`,
    `[Site "https://lichess.org"]`,
    `[White "a"]`,
    `[Black "b"]`,
    `[Result "${result}"]`,
    `[GameURL "https://lichess.org/broadcast/tour/game-13/RND12345/${gameId}"]`,
    "",
    movetext,
    "",
  ].join("\n");
}

test("gameIdOf reads broadcast GameURL and plain GameId", () => {
  assert.equal(gameIdOf(`[GameURL "https://lichess.org/broadcast/tour/game-13/RND12345/KZhwFyVX"]`), "KZhwFyVX");
  assert.equal(gameIdOf(`[GameId "Ko5vizYc"]`), "Ko5vizYc");
  assert.equal(gameIdOf(`[GameURL "https://lichess.org/broadcast/tour"]`), undefined);
  assert.equal(gameIdOf(`[Event "T"]`), undefined);
});

test("splitPgn flushes complete games and keeps the trailing partial", () => {
  const buf = game("AAAAAAAA", "1-0", "1. e4 e5 2. Nf3 Nc6 1-0") + "\n" + `[Event "T2"]\n[Result "*"]\n\n1. d4`;
  const { games, rest } = splitPgn(buf);
  assert.equal(games.length, 1);
  assert.equal(games[0].gameId, "AAAAAAAA");
  assert.equal(games[0].complete, true);
  assert.match(rest, /1\. d4/);
});

test("re-sent live games share the id so consumers replace them", () => {
  const v1 = game("AAAAAAAA", "*", "1. e4 e5 *");
  const v2 = game("AAAAAAAA", "*", "1. e4 e5 2. Nf3 *");
  const { games } = splitPgn(v1 + "\n" + v2);
  assert.equal(games.length, 2);
  assert.equal(games[0].gameId, "AAAAAAAA");
  assert.equal(games[1].gameId, "AAAAAAAA");
  assert.equal(games[1].complete, true);
});

test("snapshotFromPgn parses moves, broadcast clocks, and the live flag", () => {
  const pgn = [
    `[Event "T"]`,
    `[White "a"]`,
    `[Black "b"]`,
    `[Result "*"]`,
    `[GameURL "https://lichess.org/broadcast/tour/game-13/RND12345/KZhwFyVX"]`,
    "",
    `1. e4 { [%clk 1:59:58] } 1... c5 { [%clk 0:59:54] } *`,
    "",
  ].join("\n");
  const snap = snapshotFromPgn({ pgn, complete: true, gameId: "KZhwFyVX" });
  assert.ok(snap);
  assert.equal(snap.moves.length, 2);
  assert.equal(snap.moves[0].san, "e4");
  assert.equal(snap.moves[0].uci, "e2e4");
  assert.equal(snap.moves[0].clockMs, 3600000 + 59 * 60000 + 58 * 1000);
  assert.equal(snap.moves[1].clockMs, 59 * 60000 + 54 * 1000);
  assert.equal(snap.live, true);
});

test("SingleGameState replays the stream, converts second clocks, and finishes", () => {
  const st = new SingleGameState();
  st.handle({
    id: "rmnuFxO7",
    variant: { key: "standard" },
    players: { white: { user: { name: "w" } }, black: { user: { name: "b" } } },
  });
  st.handle({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", wc: 60, bc: 60 });
  st.handle({ fen: "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1", lm: "d2d4", wc: 60, bc: 60 });
  st.handle({ fen: "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKB1R w KQkq - 0 2", lm: "d7d5", wc: 60, bc: 30 });
  const snap = st.snapshot();
  assert.equal(snap.white, "w");
  assert.equal(snap.moves.length, 2);
  assert.equal(snap.moves[0].san, "d4");
  assert.equal(snap.moves[0].clockMs, 60000);
  assert.equal(snap.moves[1].clockMs, 30000);
  assert.equal(snap.live, true);
  st.handle({ id: "rmnuFxO7", fen: "unused", turns: 2, status: { id: 31, name: "resign" }, winner: "black" });
  assert.equal(st.finished, true);
  assert.equal(st.snapshot().result, "0-1");
  assert.equal(st.snapshot().live, false);
});

test("SingleGameState resets on reconnect replay", () => {
  const st = new SingleGameState();
  st.handle({ id: "AAAAAAAA" });
  st.handle({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" });
  st.handle({ fen: "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1", lm: "d2d4" });
  assert.equal(st.snapshot().moves.length, 1);
  st.handle({ id: "AAAAAAAA" });
  assert.equal(st.snapshot().moves.length, 0);
  st.handle({ fen: "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1", lm: "d2d4" });
  assert.equal(st.snapshot().moves.length, 1);
});