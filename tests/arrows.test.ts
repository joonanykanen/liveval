import test from "node:test";
import assert from "node:assert/strict";
import { arrowLines, lineValue } from "../src/shared/arrows.ts";
import type { EvalLine } from "../src/shared/types.ts";

const line = (multipv: number, scoreCp?: number, scoreMate?: number): EvalLine => ({
  multipv,
  depth: 30,
  scoreCp,
  scoreMate,
  nodes: 0,
  timeMs: 0,
  tbHit: false,
  pvUci: ["a2a3"],
  pvSan: ["a3"],
});

test("arrowLines keeps only the best when the gap is clear", () => {
  const ls = [line(1, -44), line(2, -487), line(3, -502)];
  assert.deepEqual(arrowLines(ls).map((l) => l.multipv), [1]);
});

test("arrowLines keeps near-ties as alternatives", () => {
  const ls = [line(1, 20), line(2, 10), line(3, -400)];
  assert.deepEqual(arrowLines(ls).map((l) => l.multipv), [1, 2]);
});

test("mate lines compare by distance on the cp scale", () => {
  assert.equal(lineValue(line(1, undefined, 2)), 99800);
  assert.equal(lineValue(line(1, undefined, -3)), -99700);
  assert.deepEqual(arrowLines([line(1, undefined, 2), line(2, undefined, 3)]).map((l) => l.multipv), [1]);
  assert.deepEqual(arrowLines([line(1, undefined, 2), line(2, 5)]).map((l) => l.multipv), [1]);
});

test("arrowLines caps at limit and survives empty input", () => {
  const ls = [line(1, 0), line(2, 0), line(3, 0), line(4, 0)];
  assert.equal(arrowLines(ls).length, 3);
  assert.deepEqual(arrowLines([]), []);
});