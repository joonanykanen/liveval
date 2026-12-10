import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLines, parseInfo, positionCommand, pruneMultipv, pushChunk, pvToSan } from "../src/main/engine/stockfish.ts";
import type { EvalLine } from "../src/shared/types.ts";

test("mergeLines keeps the deeper or fresher line per multipv", () => {
  const line = (multipv: number, depth: number, nodes: number): EvalLine => ({
    multipv,
    depth,
    scoreCp: 1,
    nodes,
    timeMs: 0,
    tbHit: false,
    pvUci: [],
    pvSan: [],
  });
  const cache = new Map<number, EvalLine>();
  mergeLines(cache, [line(1, 30, 900), line(2, 20, 100)]);
  mergeLines(cache, [line(1, 12, 50), line(2, 20, 100), line(2, 20, 400)]);
  assert.equal(cache.get(1)?.depth, 30);
  assert.equal(cache.get(1)?.nodes, 900);
  assert.equal(cache.get(2)?.nodes, 400);
  mergeLines(cache, [line(1, 31, 1000)]);
  assert.equal(cache.get(1)?.depth, 31);
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

test("parseInfo reads a multipv cp line", () => {
  const r = parseInfo("info depth 20 seldepth 28 multipv 1 score cp 35 nodes 123456 nps 987654 time 125 pv e2e4 e7e5 g1f3");
  assert.ok(r);
  assert.equal(r.depth, 20);
  assert.equal(r.multipv, 1);
  assert.equal(r.scoreCp, 35);
  assert.equal(r.nodes, 123456);
  assert.equal(r.timeMs, 125);
  assert.deepEqual(r.pvUci, ["e2e4", "e7e5", "g1f3"]);
});

test("parseInfo reads mate, wdl, and tbhits", () => {
  const r = parseInfo("info depth 18 multipv 2 score mate 3 wdl 999000 100 0 tbhits 42 pv d2d4");
  assert.ok(r);
  assert.equal(r.scoreMate, 3);
  assert.deepEqual(r.wdl, [999000, 100, 0]);
  assert.equal(r.tbHits, 42);
  assert.equal(r.multipv, 2);
});

test("parseInfo flips scores to white perspective when black to move", () => {
  const cp = "info depth 10 multipv 1 score cp 500 pv e2e4";
  assert.equal(parseInfo(cp)?.scoreCp, 500);
  assert.equal(parseInfo(cp, true)?.scoreCp, -500);
  const mate = "info depth 10 multipv 1 score mate 3 pv e2e4";
  assert.equal(parseInfo(mate)?.scoreMate, 3);
  assert.equal(parseInfo(mate, true)?.scoreMate, -3);
});

test("parseInfo drops depth-only progress lines", () => {
  assert.equal(parseInfo("info depth 25 currmove g1f3 currmovenumber 3"), null);
});

test("parseInfo ignores non-info and empty lines", () => {
  assert.equal(parseInfo("bestmove e2e4"), null);
  assert.equal(parseInfo("readyok"), null);
  assert.equal(parseInfo("info string loaded book"), null);
  assert.equal(parseInfo(""), null);
});

test("pushChunk keeps a partial line buffered across chunks", () => {
  const a = pushChunk("", "info depth 20 multipv 1");
  assert.deepEqual(a.lines, []);
  assert.equal(a.rest, "info depth 20 multipv 1");
  const b = pushChunk(a.rest, " score cp 35 nodes 99 pv e2e4\nreadyok");
  assert.deepEqual(b.lines, ["info depth 20 multipv 1 score cp 35 nodes 99 pv e2e4"]);
  assert.equal(b.rest, "readyok");
});

test("pvToSan renders SAN and stops at the first illegal move", () => {
  assert.deepEqual(pvToSan(START, ["e2e4", "e7e5", "g1f3"]), ["e4", "e5", "Nf3"]);
  assert.deepEqual(pvToSan(START, ["e2e5"]), []);
});

test("pvToSan handles promotion", () => {
  assert.deepEqual(pvToSan("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", ["a7a8q"]), ["a8=Q+"]);
});
test("positionCommand sends startpos moves, never a changed fen", () => {
  assert.equal(positionCommand([]), "position startpos");
  assert.equal(positionCommand(["e2e4", "e7e5"]), "position startpos moves e2e4 e7e5");
});

test("pruneMultipv drops cached lines above the requested count", () => {
  const l = { multipv: 0, depth: 1, nodes: 0, timeMs: 0, tbHit: false, pvUci: [], pvSan: [] };
  const inner = new Map([[1, { ...l, multipv: 1 }], [2, { ...l, multipv: 2 }], [3, { ...l, multipv: 3 }]]);
  pruneMultipv(inner, 2);
  assert.deepEqual([...inner.keys()], [1, 2]);
});
