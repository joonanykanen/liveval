import type { EvalLine } from "./types";

// Mate scores map onto the cp scale so mate and cp lines compare by gap.
export function lineValue(l: EvalLine): number {
  if (l.scoreMate !== undefined) return Math.sign(l.scoreMate) * (100000 - Math.abs(l.scoreMate) * 100);
  return l.scoreCp ?? 0;
}

// ponytail: fixed cp gap; scale with depth if shallow-line arrows flicker.
const ALT_GAP = 60;

// Lines worth an arrow: the best always, plus near-ties as alternatives.
export function arrowLines(lines: EvalLine[], limit = 3): EvalLine[] {
  if (lines.length === 0) return [];
  const best = lineValue(lines[0]);
  return lines.slice(0, limit).filter((l, i) => i === 0 || Math.abs(lineValue(l) - best) <= ALT_GAP);
}