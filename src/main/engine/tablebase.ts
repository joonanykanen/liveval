import type { WdlBadge } from "../../shared/types";

const FEN_RE = /^[rnbqkpRNBQKP1-8/]+ [wb] [KQkq-]{1,4} (-|[a-h][36]) \d+ \d+$/;
const cache = new Map<string, Promise<WdlBadge | null>>();

// Lichess tablebase WDL for <=7 men. Single-flight per FEN, cached.
export function lookupWdl(fen: string): Promise<WdlBadge | null> {
  if (!FEN_RE.test(fen)) return Promise.resolve(null);
  const hit = cache.get(fen);
  if (hit) return hit;
  const p = fetchWdl(fen);
  cache.set(fen, p);
  if (cache.size > 500) {
    const first = cache.keys().next().value;
    if (first !== undefined && first !== fen) cache.delete(first);
  }
  return p;
}

async function fetchWdl(fen: string): Promise<WdlBadge | null> {
  try {
    const res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { category?: string; dtz?: number };
    if (!body.category) return null;
    return { fen, category: body.category, dtz: body.dtz ?? null };
  } catch {
    return null;
  }
}