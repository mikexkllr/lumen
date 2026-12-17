import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/** "Überfahrt": bring everybody across the river, but some must never be left alone together. */
const Params = z.object({
  driver: z.object({ label: z.string().max(16), icon: z.string().max(4) }).strict(),
  cargo: z.array(z.object({ id: z.string(), label: z.string().max(16), icon: z.string().max(4) }).strict()).min(2).max(5),
  seats: z.number().int().min(1).max(2).default(1),
  /** Pairs that must not be on a bank without the driver. */
  never: z.array(z.object({ pair: z.tuple([z.string(), z.string()]), why: z.string().max(80) }).strict()).min(1).max(4),
  maxMoves: z.number().int().min(1).max(30).default(15),
});

export type RiverParams = z.infer<typeof Params>;
export interface RiverState {
  /** Cargo ids on the far bank. */
  far: string[];
  boat: 'near' | 'far';
  aboard: string[];
  moves: number;
  /** Index of the rule that was broken. */
  broken: number | null;
}
export type RiverAction = { type: 'board'; id: string } | { type: 'cross' } | { type: 'reset' };

const start = (): RiverState => ({ far: [], boat: 'near', aboard: [], moves: 0, broken: null });
const solved = (s: RiverState, p: RiverParams) => s.far.length === p.cargo.length;
const over = (s: RiverState, p: RiverParams) => solved(s, p) || s.broken !== null || s.moves >= p.maxMoves;
const sideOf = (s: RiverState, id: string) => (s.far.includes(id) ? 'far' : 'near');

export const riverWidget: WidgetDefinition<RiverParams, RiverState, RiverAction> = {
  kind: 'river',
  title: { de: 'Überfahrt', en: 'River crossing' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: () => start(),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start();
    if (over(s, p)) return s;
    if (a.type === 'board') {
      if (!p.cargo.some((c) => c.id === a.id)) return s;
      if (s.aboard.includes(a.id)) return { ...s, aboard: s.aboard.filter((x) => x !== a.id) };
      if (sideOf(s, a.id) !== s.boat) return s;
      // a full boat swaps the last passenger
      return { ...s, aboard: s.aboard.length >= p.seats ? [...s.aboard.slice(0, -1), a.id] : [...s.aboard, a.id] };
    }
    const boat = s.boat === 'near' ? 'far' : 'near';
    const far = boat === 'far' ? [...s.far, ...s.aboard] : s.far.filter((x) => !s.aboard.includes(x));
    const broken = p.never.findIndex(({ pair: [x, y] }) => {
      const sx = far.includes(x) ? 'far' : 'near';
      return sx === (far.includes(y) ? 'far' : 'near') && sx !== boat;
    });
    return { far: [...far].sort(), boat, aboard: [], moves: s.moves + 1, broken: broken >= 0 ? broken : null };
  },
  actions(s, p) {
    if (over(s, p)) return [];
    const out: RiverAction[] = [{ type: 'cross' }];
    for (const c of p.cargo) if (sideOf(s, c.id) === s.boat && !s.aboard.includes(c.id) && s.aboard.length < p.seats) out.push({ type: 'board', id: c.id });
    return out;
  },
  outcome: (s, p) => (solved(s, p) ? 'won' : over(s, p) ? 'lost' : null),
  isAnswered: (s, p) => over(s, p),
  isSolved: (s, p) => solved(s, p) && s.broken === null,
  diagnose: (s, _a, p, locale) => (s.broken !== null ? `${p.never[s.broken].why} ${t(locale, 'Überleg, wen du zur Not wieder mit zurücknimmst.', 'Think about whom you could take back again.')}` : t(locale, `Mehr als ${p.maxMoves} Fahrten gibt es nicht.`, `There are no more than ${p.maxMoves} crossings.`)),
  solve: (p) => shortest<RiverState, RiverAction>(start(), { actions: (s) => riverWidget.actions!(s, p), apply: (s, a) => riverWidget.applyAction(s, a, p), goal: (s) => solved(s, p) && s.broken === null, key: (s) => `${s.far}|${s.boat}|${[...s.aboard].sort()}|${s.broken}` })?.state ?? null,
  scope: (s) => ({ moves: s.moves, across: s.far.length }),
  describe(s, p, locale) {
    const name = (id: string) => p.cargo.find((c) => c.id === id)!.label;
    const near = p.cargo.filter((c) => !s.far.includes(c.id)).map((c) => c.label).join(', ') || '–';
    return t(locale, `Fluss. Diesseits: ${near}. Drüben: ${s.far.map(name).join(', ') || '–'}. Boot mit ${p.driver.label} ${s.boat === 'near' ? 'diesseits' : 'drüben'}, an Bord: ${s.aboard.map(name).join(', ') || 'niemand'}. Fahrt ${s.moves} von höchstens ${p.maxMoves}. ${p.never.map((r) => r.why).join(' ')}`, `River. This side: ${near}. Across: ${s.far.map(name).join(', ') || '–'}. Boat with ${p.driver.label} ${s.boat === 'near' ? 'on this side' : 'across'}, aboard: ${s.aboard.map(name).join(', ') || 'nobody'}. Crossing ${s.moves} of at most ${p.maxMoves}. ${p.never.map((r) => r.why).join(' ')}`);
  },
  validateState: (s, p) => (s.aboard.length <= p.seats ? [] : ['boat overloaded']),
  lint(p, _a, locale) {
    const ids = new Set(p.cargo.map((c) => c.id));
    return p.never.some((r) => !ids.has(r.pair[0]) || !ids.has(r.pair[1])) ? [{ level: 'error', code: 'river.rule', message: t(locale, 'Eine Regel nennt jemanden, der nicht mitfährt.', 'A rule names somebody who is not there.') } as LintIssue] : [];
  },
};
