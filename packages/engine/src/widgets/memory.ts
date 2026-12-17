import { z } from 'zod';
import { hashString, mulberry32, shuffle } from '../rng.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/** "Memory": turn over two cards at a time and find what belongs together – a term and its meaning, a formula and its graph. */
const Params = z.object({
  pairs: z.array(z.object({ a: z.string().min(1).max(40), b: z.string().min(1).max(40) }).strict()).min(3).max(8),
  /** Cards lie face up (a first, gentle round). */
  open: z.boolean().default(false),
});

export type MemoryParams = z.infer<typeof Params>;
export interface MemoryState {
  /** Card ids on the table: pair · 2 + side. */
  cards: number[];
  up: number[];
  found: number[];
  turns: number;
}
export type MemoryAction = { type: 'turn'; at: number } | { type: 'reset' };

function deal(p: MemoryParams): number[] {
  const ids = p.pairs.flatMap((_x, i) => [i * 2, i * 2 + 1]);
  return shuffle(ids, mulberry32(hashString(p.pairs.map((x) => `${x.a}=${x.b}`).join('|'))));
}
export const memoryText = (p: MemoryParams, id: number) => (id % 2 ? p.pairs[id >> 1].b : p.pairs[id >> 1].a);
const start = (p: MemoryParams): MemoryState => ({ cards: deal(p), up: [], found: [], turns: 0 });
const solved = (s: MemoryState, p: MemoryParams) => s.found.length === p.pairs.length;

export const memoryWidget: WidgetDefinition<MemoryParams, MemoryState, MemoryAction> = {
  kind: 'memory',
  title: { de: 'Memory', en: 'Memory' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    const id = s.cards[a.at];
    if (id === undefined || s.found.includes(id >> 1)) return s;
    // two cards are up that do not match: the next tap turns them back and opens a new one
    const up = s.up.length === 2 ? [] : s.up;
    if (up.includes(a.at)) return s;
    const now = [...up, a.at];
    if (now.length < 2) return { ...s, up: now };
    const pair = s.cards[now[0]] >> 1 === id >> 1;
    return { ...s, up: pair ? [] : now, found: pair ? [...s.found, id >> 1] : s.found, turns: s.turns + 1 };
  },
  actions: (s, p) => (solved(s, p) ? [] : s.cards.map((_c, at) => ({ type: 'turn' as const, at })).filter(({ at }) => !s.found.includes(s.cards[at] >> 1) && !(s.up.length < 2 && s.up.includes(at)))),
  outcome: (s, p) => (solved(s, p) ? 'won' : null),
  isAnswered: (s, p) => solved(s, p),
  isSolved: (s, p) => solved(s, p),
  solve: (p) => ({ cards: deal(p), up: [], found: p.pairs.map((_x, i) => i), turns: p.pairs.length }),
  scope: (s) => ({ turns: s.turns, found: s.found.length }),
  describe(s, p, locale) {
    const up = s.up.map((at) => memoryText(p, s.cards[at])).join(', ');
    const found = s.found.map((i) => `${p.pairs[i].a} – ${p.pairs[i].b}`).join('; ');
    return t(locale, `Memory mit ${p.pairs.length} Paaren. Gefunden: ${found || 'noch keins'}.${up ? ` Aufgedeckt: ${up}.` : ''} Züge: ${s.turns}.`, `Memory with ${p.pairs.length} pairs. Found: ${found || 'none yet'}.${up ? ` Face up: ${up}.` : ''} Turns: ${s.turns}.`);
  },
  validateState: (s) => (s.up.length <= 2 ? [] : ['three cards up']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    const all = p.pairs.flatMap((x) => [x.a, x.b]);
    if (new Set(all).size !== all.length) issues.push({ level: 'error', code: 'memory.duplicate', message: t(locale, 'Zwei Karten zeigen dasselbe.', 'Two cards show the same.') });
    return issues;
  },
};
