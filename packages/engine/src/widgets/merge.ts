import { z } from 'zod';
import { mulberry32 } from '../rng.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Verschmelzen" (the sliding game 2048): push all tiles to one side, equal neighbours
 * merge into the next one of the chain – 2, 4, 8, 16 … or H, He, C, O, Si, Fe as in a star.
 * New tiles follow from the seed, so the game is the same for everybody and can be proven winnable.
 */
const Params = z.object({
  size: z.number().int().min(3).max(4).default(4),
  /** Names of the chain, smallest first. */
  chain: z.array(z.string().min(1).max(8)).min(3).max(12),
  /** Reach this link of the chain (index from 0). */
  target: z.number().int().min(2).max(11),
  seed: z.number().int().min(1).default(1),
  maxMoves: z.number().int().min(5).max(400).optional(),
});

export type MergeParams = z.infer<typeof Params>;
export type MergeDir = 'left' | 'right' | 'up' | 'down';
export interface MergeTile {
  id: number;
  /** Index in the chain. */
  k: number;
  at: number;
}
export interface MergeState {
  tiles: MergeTile[];
  next: number;
  moves: number;
  best: number;
  stuck: boolean;
}
export type MergeAction = { type: 'push'; dir: MergeDir } | { type: 'reset' };

const DIRS: MergeDir[] = ['left', 'down', 'right', 'up'];

function spawn(p: MergeParams, tiles: MergeTile[], next: number): MergeTile[] {
  const free = Array.from({ length: p.size * p.size }, (_v, i) => i).filter((i) => !tiles.some((x) => x.at === i));
  if (!free.length) return tiles;
  const rnd = mulberry32(p.seed * 7919 + next * 104729);
  return [...tiles, { id: next, k: rnd() < 0.88 ? 0 : 1, at: free[Math.floor(rnd() * free.length)] }];
}

function slide(p: MergeParams, tiles: MergeTile[], dir: MergeDir): { tiles: MergeTile[]; moved: boolean } {
  const n = p.size;
  const out: MergeTile[] = [];
  let moved = false;
  for (let line = 0; line < n; line++) {
    const cell = (i: number) => (dir === 'left' ? line * n + i : dir === 'right' ? line * n + n - 1 - i : dir === 'up' ? i * n + line : (n - 1 - i) * n + line);
    let to = 0;
    let last: MergeTile | null = null;
    let merged = false;
    for (let i = 0; i < n; i++) {
      const tile = tiles.find((x) => x.at === cell(i));
      if (!tile) continue;
      if (last && !merged && last.k === tile.k && last.k < p.chain.length - 1) {
        out[out.length - 1] = { id: tile.id, k: tile.k + 1, at: last.at };
        last = out[out.length - 1];
        merged = true;
        moved = true;
      } else {
        const put: MergeTile = { ...tile, at: cell(to++) };
        if (put.at !== tile.at) moved = true;
        out.push(put);
        last = put;
        merged = false;
      }
    }
  }
  return { tiles: out, moved };
}

const bestOf = (tiles: MergeTile[]) => tiles.reduce((m, x) => Math.max(m, x.k), 0);

function start(p: MergeParams): MergeState {
  const a = spawn(p, [], 1);
  const b = spawn(p, a, 2);
  return { tiles: b, next: 3, moves: 0, best: bestOf(b), stuck: false };
}

function push(p: MergeParams, s: MergeState, dir: MergeDir): MergeState {
  const r = slide(p, s.tiles, dir);
  if (!r.moved) return s;
  const tiles = spawn(p, r.tiles, s.next);
  const moves = s.moves + 1;
  const stuck = DIRS.every((d) => !slide(p, tiles, d).moved) || (p.maxMoves !== undefined && moves >= p.maxMoves);
  return { tiles, next: s.next + 1, moves, best: Math.max(s.best, bestOf(tiles)), stuck };
}

/** How promising a board is: free squares, big tiles in a corner row, neighbours alike. */
function promise(p: MergeParams, s: MergeState): number {
  const n = p.size;
  const g = Array(n * n).fill(-1);
  for (const x of s.tiles) g[x.at] = x.k;
  let v = (n * n - s.tiles.length) * 2.6;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = g[r * n + c];
    if (k < 0) continue;
    // a snake from the bottom left corner
    const rank = (n - 1 - r) * n + ((n - 1 - r) % 2 ? n - 1 - c : c);
    v += 2 ** k * (1 - rank / (n * n)) * 0.9;
    if (c + 1 < n && g[r * n + c + 1] === k) v += 1.2;
    if (r + 1 < n && g[(r + 1) * n + c] === k) v += 1.2;
  }
  return v;
}

/** Beam search: the tiles to come are fixed by the seed, so a handful of good lines is enough. */
export function mergeSolve(p: MergeParams): MergeState | null {
  let beam = [start(p)];
  for (let i = 0; i < (p.maxMoves ?? 400) && beam.length; i++) {
    const seen = new Set<string>();
    const next: { s: MergeState; v: number }[] = [];
    for (const s of beam) for (const d of DIRS) {
      const r = push(p, s, d);
      if (r === s) continue;
      if (r.best >= p.target) return r;
      if (r.stuck) continue;
      const key = r.tiles.map((x) => `${x.at}:${x.k}`).sort().join();
      if (seen.has(key)) continue;
      seen.add(key);
      next.push({ s: r, v: promise(p, r) });
    }
    beam = next.sort((a, b) => b.v - a.v).slice(0, 24).map((x) => x.s);
  }
  return null;
}

export const mergeWidget: WidgetDefinition<MergeParams, MergeState, MergeAction> = {
  kind: 'merge',
  title: { de: 'Verschmelzen', en: 'Merge' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    return s.stuck || s.best >= p.target ? s : push(p, s, a.dir);
  },
  actions: (s, p) => (s.stuck || s.best >= p.target ? [] : DIRS.filter((d) => slide(p, s.tiles, d).moved).map((dir) => ({ type: 'push' as const, dir }))),
  outcome: (s, p) => (s.best >= p.target ? 'won' : s.stuck ? 'lost' : null),
  isAnswered: (s, p) => s.stuck || s.best >= p.target,
  isSolved: (s, p) => s.best >= p.target,
  diagnose: (s, _a, p, locale) => t(locale, `Bis »${p.chain[s.best]}« bist du gekommen. Halte das größte Feld in einer Ecke und schieb es nie von dort weg.`, `You got as far as “${p.chain[s.best]}”. Keep the biggest tile in a corner and never push it away from there.`),
  solve: (p) => mergeSolve(p),
  scope: (s) => ({ best: s.best, moves: s.moves }),
  describe(s, p, locale) {
    const rows = Array.from({ length: p.size }, (_v, r) => Array.from({ length: p.size }, (_w, c) => { const x = s.tiles.find((q) => q.at === r * p.size + c); return x ? p.chain[x.k] : '–'; }).join(' ')).join(' / ');
    return t(locale, `Schiebespiel. Reihen: ${rows}. Ziel: ${p.chain[p.target]}. Züge: ${s.moves}.`, `Sliding game. Rows: ${rows}. Target: ${p.chain[p.target]}. Moves: ${s.moves}.`);
  },
  validateState: (s, p) => (new Set(s.tiles.map((x) => x.at)).size === s.tiles.length && s.tiles.every((x) => x.at >= 0 && x.at < p.size * p.size) ? [] : ['tiles overlap']),
  lint: (p, _a, locale) => (p.target >= p.chain.length ? [{ level: 'error', code: 'merge.target', message: t(locale, 'target liegt hinter dem Ende der Kette.', 'target lies beyond the end of the chain.') } as LintIssue] : []),
};
