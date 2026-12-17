import { z } from 'zod';
import { evaluate, formatNumber } from '../expr.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Jagd" – find something hidden with few questions.
 *  number: a number between min and max; every guess is answered with higher or lower. The
 *          computer has not decided yet – it always keeps the bigger half, so only halving wins.
 *  grid:   a treasure on a map; every probe says how far away it is (locating with distances, like GPS).
 *  valley: the lowest point of a hidden landscape; every probe shows height and slope there.
 */
const Params = z.object({
  mode: z.enum(['number', 'grid', 'valley']),
  tries: z.number().int().min(1).max(14),
  min: z.number().default(1),
  max: z.number().default(100),
  unit: z.string().max(12).optional(),
  /** grid: size of the map and where the treasure lies (column, row from the top left, from 0). */
  cols: z.number().int().min(3).max(10).default(7),
  rows: z.number().int().min(3).max(10).default(7),
  treasure: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(),
  metric: z.enum(['direct', 'steps']).default('direct'),
  /** valley: the hidden function of x, and how close to the minimum counts. */
  expr: z.string().max(120).optional(),
  tolerance: z.number().positive().default(0.25),
});

export type HuntParams = z.infer<typeof Params>;
export interface HuntProbe {
  x: number;
  y?: number;
  /** number: −1 lower, 1 higher, 0 found · grid: distance · valley: height */
  r: number;
  slope?: number;
}
export interface HuntState {
  probes: HuntProbe[];
  lo: number;
  hi: number;
  found: boolean;
}
export type HuntAction = { type: 'probe'; x: number; y?: number } | { type: 'reset' };

export const huntHeight = (p: HuntParams, x: number): number => {
  const v = evaluate(p.expr ?? '0', { x, pi: Math.PI });
  return typeof v === 'number' ? v : NaN;
};
const slopeOf = (p: HuntParams, x: number) => {
  const h = (p.max - p.min) / 4000;
  return (huntHeight(p, x + h) - huntHeight(p, x - h)) / (2 * h);
};

/** Where the valley is deepest (a fine scan; the landscape is smooth). */
export function huntMinimum(p: HuntParams): number {
  let best = p.min;
  let low = Infinity;
  for (let i = 0; i <= 2000; i++) {
    const x = p.min + ((p.max - p.min) * i) / 2000;
    const y = huntHeight(p, x);
    if (y < low) {
      low = y;
      best = x;
    }
  }
  return Math.round(best * 1000) / 1000;
}

export function huntDistance(p: HuntParams, x: number, y: number): number {
  const [tx, ty] = p.treasure ?? [0, 0];
  return p.metric === 'steps' ? Math.abs(tx - x) + Math.abs(ty - y) : Math.hypot(tx - x, ty - y);
}

const start = (p: HuntParams): HuntState => ({ probes: [], lo: p.min, hi: p.max, found: false });
const over = (s: HuntState, p: HuntParams) => s.found || s.probes.length >= p.tries;

export const huntWidget: WidgetDefinition<HuntParams, HuntState, HuntAction> = {
  kind: 'hunt',
  title: { de: 'Auf der Jagd', en: 'On the hunt' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (over(s, p) || typeof a.x !== 'number' || !Number.isFinite(a.x)) return s;
    if (p.mode === 'number') {
      const x = Math.round(a.x);
      if (x < p.min || x > p.max) return s;
      // a guess outside what is still possible is answered truthfully and wastes a try
      const below = Math.max(0, Math.min(x - 1, s.hi) - s.lo + 1);
      const above = Math.max(0, s.hi - Math.max(x + 1, s.lo) + 1);
      if (x >= s.lo && x <= s.hi && below === 0 && above === 0) return { ...s, probes: [...s.probes, { x, r: 0 }], found: true };
      const r = above >= below ? 1 : -1;
      return { ...s, probes: [...s.probes, { x, r }], lo: r === 1 ? Math.max(s.lo, x + 1) : s.lo, hi: r === -1 ? Math.min(s.hi, x - 1) : s.hi };
    }
    if (p.mode === 'grid') {
      const x = Math.round(a.x);
      const y = Math.round(a.y ?? -1);
      if (x < 0 || y < 0 || x >= p.cols || y >= p.rows || s.probes.some((q) => q.x === x && q.y === y)) return s;
      const d = huntDistance(p, x, y);
      return { ...s, probes: [...s.probes, { x, y, r: Math.round(d * 10) / 10 }], found: d === 0 };
    }
    const x = Math.round(Math.min(p.max, Math.max(p.min, a.x)) * 100) / 100;
    const r = huntHeight(p, x);
    return { ...s, probes: [...s.probes, { x, r: Math.round(r * 1000) / 1000, slope: Math.round(slopeOf(p, x) * 1000) / 1000 }], found: Math.abs(x - huntMinimum(p)) <= p.tolerance + 1e-9 };
  },
  actions(s, p) {
    if (over(s, p)) return [];
    if (p.mode === 'number') return [p.min, Math.floor((s.lo + s.hi) / 2), p.max].map((x) => ({ type: 'probe' as const, x }));
    if (p.mode === 'grid') return Array.from({ length: p.cols * p.rows }, (_v, i) => ({ type: 'probe' as const, x: i % p.cols, y: Math.floor(i / p.cols) })).filter((a) => !s.probes.some((q) => q.x === a.x && q.y === a.y));
    return Array.from({ length: 9 }, (_v, i) => ({ type: 'probe' as const, x: p.min + ((p.max - p.min) * i) / 8 }));
  },
  outcome: (s, p) => (s.found ? 'won' : over(s, p) ? 'lost' : null),
  isAnswered: (s, p) => over(s, p),
  isSolved: (s) => s.found,
  diagnose(_s, _a, p, locale) {
    if (p.mode === 'number') return t(locale, 'Keine Versuche mehr. Rate immer die Mitte von dem, was noch möglich ist – so halbierst du jedes Mal.', 'No tries left. Always guess the middle of what is still possible – that halves it every time.');
    if (p.mode === 'grid') return t(locale, 'Keine Versuche mehr. Jede Entfernung beschreibt einen Ring um deinen Punkt. Das Ziel liegt dort, wo sich die Ringe treffen.', 'No tries left. Every distance is a ring around your point. The target lies where the rings meet.');
    return t(locale, 'Keine Versuche mehr. Geh immer bergab: Steigt es nach rechts, liegt das Tal links.', 'No tries left. Always go downhill: if it rises to the right, the valley is on the left.');
  },
  solve(p) {
    let s = start(p);
    if (p.mode === 'number') {
      for (let i = 0; i < p.tries && !s.found; i++) s = huntWidget.applyAction(s, { type: 'probe', x: Math.floor((s.lo + s.hi) / 2) }, p);
      return s.found ? s : null;
    }
    if (p.mode === 'grid') return p.treasure ? huntWidget.applyAction(s, { type: 'probe', x: p.treasure[0], y: p.treasure[1] }, p) : null;
    return huntWidget.applyAction(s, { type: 'probe', x: huntMinimum(p) }, p);
  },
  scope: (s) => ({ tries: s.probes.length, found: s.found, lo: s.lo, hi: s.hi }),
  describe(s, p, locale) {
    const left = p.tries - s.probes.length;
    const f = (n: number) => formatNumber(n, locale);
    if (p.mode === 'number') {
      const list = s.probes.map((q) => `${f(q.x)}: ${q.r === 0 ? t(locale, 'gefunden', 'found') : q.r > 0 ? t(locale, 'höher', 'higher') : t(locale, 'tiefer', 'lower')}`).join(', ');
      return t(locale, `Gesucht: eine Zahl von ${f(p.min)} bis ${f(p.max)}. ${list ? `Bisher – ${list}. ` : ''}Noch ${left} Versuche.`, `Wanted: a number from ${f(p.min)} to ${f(p.max)}. ${list ? `So far – ${list}. ` : ''}${left} tries left.`);
    }
    if (p.mode === 'grid') {
      const list = s.probes.map((q) => `${String.fromCharCode(65 + q.x)}${(q.y ?? 0) + 1}: ${f(q.r)}`).join(', ');
      return t(locale, `Karte mit ${p.cols} mal ${p.rows} Feldern, ein Ziel ist versteckt. ${list ? `Entfernungen – ${list}. ` : ''}Noch ${left} Versuche.`, `Map of ${p.cols} by ${p.rows} squares with a hidden target. ${list ? `Distances – ${list}. ` : ''}${left} tries left.`);
    }
    const list = s.probes.map((q) => `x = ${f(q.x)}: ${t(locale, 'Höhe', 'height')} ${f(Math.round(q.r * 100) / 100)}, ${t(locale, 'Steigung', 'slope')} ${f(Math.round((q.slope ?? 0) * 100) / 100)}`).join('; ');
    return t(locale, `Verborgene Landschaft von ${f(p.min)} bis ${f(p.max)}, gesucht ist der tiefste Punkt. ${list ? `Proben – ${list}. ` : ''}Noch ${left} Versuche.`, `Hidden landscape from ${f(p.min)} to ${f(p.max)}, looking for the lowest point. ${list ? `Probes – ${list}. ` : ''}${left} tries left.`);
  },
  validateState: (s, p) => (s.probes.length <= p.tries && (p.mode !== 'number' || s.lo <= s.hi) ? [] : ['hunt state']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (p.mode === 'number') {
      const n = p.max - p.min + 1;
      const need = Math.ceil(Math.log2(n + 1));
      if (p.tries < need) issues.push({ level: 'error', code: 'hunt.tries', message: t(locale, `Für ${n} Zahlen braucht man ${need} Versuche.`, `${n} numbers need ${need} tries.`) });
    } else if (p.mode === 'grid') {
      if (!p.treasure || p.treasure[0] >= p.cols || p.treasure[1] >= p.rows) issues.push({ level: 'error', code: 'hunt.treasure', message: t(locale, 'Der Schatz fehlt oder liegt außerhalb der Karte.', 'The treasure is missing or off the map.') });
      if (p.tries < 3) issues.push({ level: 'warning', code: 'hunt.tries', message: t(locale, 'Mit weniger als 3 Versuchen ist es reines Glück.', 'Fewer than 3 tries is pure luck.') });
    } else {
      const ys = [0, 0.25, 0.5, 0.75, 1].map((k) => {
        try {
          return huntHeight(p, p.min + (p.max - p.min) * k);
        } catch {
          return NaN;
        }
      });
      if (!p.expr || ys.some((y) => !Number.isFinite(y))) issues.push({ level: 'error', code: 'hunt.expr', message: t(locale, 'expr fehlt oder lässt sich nicht ausrechnen.', 'expr is missing or cannot be evaluated.') });
    }
    return issues;
  },
};
