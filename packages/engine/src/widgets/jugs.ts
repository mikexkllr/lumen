import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/** "Umfüllen": measure an exact amount with jugs that have no marks. Behind it: the greatest common divisor. */
const Params = z.object({
  jugs: z.array(z.number().int().min(1).max(24)).min(2).max(3),
  goal: z.number().int().min(1).max(24),
  /** Amounts at the start (empty when left out). */
  start: z.array(z.number().int().min(0)).optional(),
  /** Without a tap nothing can be filled or poured away – only from jug to jug. */
  tap: z.boolean().default(true),
  maxMoves: z.number().int().min(1).max(20).default(12),
  unit: z.string().max(6).default('l'),
});

export type JugsParams = z.infer<typeof Params>;
export interface JugsState {
  now: number[];
  moves: number;
}
export type JugsAction = { type: 'fill'; i: number } | { type: 'empty'; i: number } | { type: 'pour'; from: number; to: number } | { type: 'reset' };

const start = (p: JugsParams): JugsState => ({ now: p.jugs.map((_c, i) => p.start?.[i] ?? 0), moves: 0 });
const solved = (s: JugsState, p: JugsParams) => s.now.includes(p.goal);

export const jugsWidget: WidgetDefinition<JugsParams, JugsState, JugsAction> = {
  kind: 'jugs',
  title: { de: 'Umfüllen', en: 'Pouring' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (s.moves >= p.maxMoves || solved(s, p)) return s;
    const now = [...s.now];
    if (a.type === 'pour') {
      if (a.from === a.to || now[a.from] === undefined || now[a.to] === undefined) return s;
      const n = Math.min(now[a.from], p.jugs[a.to] - now[a.to]);
      now[a.from] -= n;
      now[a.to] += n;
    } else if (!p.tap || now[a.i] === undefined) return s;
    else now[a.i] = a.type === 'fill' ? p.jugs[a.i] : 0;
    return now.every((v, i) => v === s.now[i]) ? s : { now, moves: s.moves + 1 };
  },
  actions(s, p) {
    if (s.moves >= p.maxMoves || solved(s, p)) return [];
    const out: JugsAction[] = [];
    p.jugs.forEach((cap, i) => {
      if (p.tap && s.now[i] < cap) out.push({ type: 'fill', i });
      if (p.tap && s.now[i] > 0) out.push({ type: 'empty', i });
      p.jugs.forEach((c2, j) => {
        if (i !== j && s.now[i] > 0 && s.now[j] < c2) out.push({ type: 'pour', from: i, to: j });
      });
    });
    return out;
  },
  outcome: (s, p) => (solved(s, p) ? 'won' : s.moves >= p.maxMoves ? 'lost' : null),
  isAnswered: (s, p) => solved(s, p) || s.moves >= p.maxMoves,
  isSolved: (s, p) => solved(s, p),
  diagnose: (_s, _a, p, locale) => t(locale, `Nach ${p.maxMoves} Zügen ist ${p.goal} ${p.unit} noch nicht dabei. Tipp: Gieß immer in dieselbe Richtung um und leere den vollen Krug.`, `After ${p.maxMoves} moves there is no ${p.goal} ${p.unit} yet. Tip: always pour in the same direction and empty the full jug.`),
  solve: (p) => shortest<JugsState, JugsAction>(start(p), { actions: (s) => jugsWidget.actions!(s, p), apply: (s, a) => jugsWidget.applyAction(s, a, p), goal: (s) => solved(s, p), key: (s) => s.now.join() })?.state ?? null,
  scope: (s) => ({ now: s.now, moves: s.moves }),
  describe: (s, p, locale) => t(locale, `Krüge mit ${p.jugs.map((c, i) => `${s.now[i]} von ${c} ${p.unit}`).join(', ')}. Gesucht: genau ${p.goal} ${p.unit}. Zug ${s.moves} von ${p.maxMoves}.`, `Jugs holding ${p.jugs.map((c, i) => `${s.now[i]} of ${c} ${p.unit}`).join(', ')}. Wanted: exactly ${p.goal} ${p.unit}. Move ${s.moves} of ${p.maxMoves}.`),
  validateState: (s, p) => (s.now.every((v, i) => v >= 0 && v <= p.jugs[i]) ? [] : ['jug overflow']),
  lint: (p, _a, locale) => (p.start && p.start.some((v, i) => v > (p.jugs[i] ?? 0)) ? [{ level: 'error', code: 'jugs.start', message: t(locale, 'Ein Krug ist am Anfang übervoll.', 'A jug starts overfull.') } as LintIssue] : []),
};
