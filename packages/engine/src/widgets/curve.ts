import { z } from 'zod';
import { formatNumber } from '../expr.ts';
import { evalMath, parseMath } from '../math.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Sternenflug": bend a curve with its parameters so that it flies through every star and
 * misses the rocks. Functions are learned by feel – what does a do, what does b do?
 */
const Params = z.object({
  /** Function of x and the parameters, e.g. "a*(x - b)^2 + c". */
  expr: z.string().min(1).max(80),
  params: z.array(z.object({ id: z.string().regex(/^[a-z]$/), min: z.number(), max: z.number(), step: z.number().positive(), initial: z.number() }).strict()).min(1).max(3),
  x: z.tuple([z.number(), z.number()]).default([-6, 6]),
  y: z.tuple([z.number(), z.number()]).default([-5, 5]),
  stars: z.array(z.object({ x: z.number(), y: z.number() }).strict()).min(1).max(6),
  rocks: z.array(z.object({ x: z.number(), y: z.number(), r: z.number().positive().max(3).default(0.6) }).strict()).max(5).default([]),
  tolerance: z.number().positive().default(0.3),
});

export type CurveParams = z.infer<typeof Params>;
export interface CurveState {
  values: Record<string, number>;
}
export type CurveAction = { type: 'set'; id: string; value: number } | { type: 'reset' };

type P = CurveParams['params'][number];
const snap = (v: number, s: P) => Math.round(Math.min(s.max, Math.max(s.min, s.min + Math.round((v - s.min) / s.step) * s.step)) * 1e6) / 1e6;

export function curveFn(p: CurveParams, values: Record<string, number>): (x: number) => number {
  const node = parseMath(p.expr, ['x', ...p.params.map((q) => q.id)]);
  return (x) => evalMath(node, { ...values, x });
}

export interface CurveHits {
  stars: boolean[];
  rocks: boolean[];
}

export function curveHits(p: CurveParams, values: Record<string, number>): CurveHits {
  const f = curveFn(p, values);
  return {
    stars: p.stars.map((s) => Math.abs(f(s.x) - s.y) <= p.tolerance + 1e-9),
    rocks: p.rocks.map((r) => {
      for (let i = -12; i <= 12; i++) {
        const x = r.x + (r.r * i) / 12;
        if (Math.hypot(x - r.x, f(x) - r.y) < r.r) return true;
      }
      return false;
    }),
  };
}

const start = (p: CurveParams): CurveState => ({ values: Object.fromEntries(p.params.map((q) => [q.id, snap(q.initial, q)])) });
const done = (p: CurveParams, s: CurveState) => {
  const h = curveHits(p, s.values);
  return h.stars.every(Boolean) && !h.rocks.some(Boolean);
};

/** Tries every position of the sliders. */
export function curveSolve(p: CurveParams): CurveState | null {
  const grids = p.params.map((q) => Array.from({ length: Math.round((q.max - q.min) / q.step) + 1 }, (_v, i) => snap(q.min + i * q.step, q)));
  const node = parseMath(p.expr, ['x', ...p.params.map((q) => q.id)]);
  let best: { values: Record<string, number>; off: number } | null = null;
  const walk = (k: number, values: Record<string, number>) => {
    if (k === grids.length) {
      let off = 0;
      for (const s of p.stars) {
        const d = Math.abs(evalMath(node, { ...values, x: s.x }) - s.y);
        if (!(d <= p.tolerance + 1e-9)) return;
        off += d;
      }
      if ((!best || off < best.off) && done(p, { values })) best = { values: { ...values }, off };
      return;
    }
    for (const v of grids[k]) walk(k + 1, { ...values, [p.params[k].id]: v });
  };
  walk(0, {});
  return best ? { values: (best as { values: Record<string, number> }).values } : null;
}

export const curveWidget: WidgetDefinition<CurveParams, CurveState, CurveAction> = {
  kind: 'curve',
  title: { de: 'Sternenflug', en: 'Star flight' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    const q = p.params.find((x) => x.id === a.id);
    return q && Number.isFinite(a.value) ? { values: { ...s.values, [a.id]: snap(a.value, q) } } : s;
  },
  actions: (s, p) => p.params.flatMap((q) => [s.values[q.id] - q.step, s.values[q.id] + q.step].filter((v) => v >= q.min - 1e-9 && v <= q.max + 1e-9).map((v) => ({ type: 'set' as const, id: q.id, value: snap(v, q) }))),
  outcome: (s, p) => (curveWidget.isSolved!(s, p) ? 'won' : null),
  isAnswered: () => true,
  isSolved: (s, p) => done(p, s),
  diagnose(s, _a, p, locale) {
    const h = curveHits(p, s.values);
    const n = h.stars.filter(Boolean).length;
    if (h.rocks.some(Boolean)) return t(locale, 'Die Kurve streift einen Felsen.', 'The curve touches a rock.');
    return t(locale, `${n} von ${p.stars.length} Sternen getroffen. Dreh immer nur an einem Regler und schau, was sich bewegt.`, `${n} of ${p.stars.length} stars hit. Turn only one control at a time and watch what moves.`);
  },
  solve: (p) => curveSolve(p),
  scope: (s, p) => ({ ...s.values, hits: curveHits(p, s.values).stars.filter(Boolean).length }),
  describe(s, p, locale) {
    const f = (n: number) => formatNumber(n, locale);
    const h = curveHits(p, s.values);
    const vals = p.params.map((q) => `${q.id} = ${f(s.values[q.id])}`).join(', ');
    const stars = p.stars.map((st, i) => `(${f(st.x)} | ${f(st.y)}) ${h.stars[i] ? t(locale, 'getroffen', 'hit') : t(locale, 'verfehlt', 'missed')}`).join(', ');
    const rocks = p.rocks.map((r) => `(${f(r.x)} | ${f(r.y)})`).join(', ');
    return t(locale, `Kurve y = ${p.expr} mit ${vals}. Sterne: ${stars}.${rocks ? ` Felsen bei ${rocks}.` : ''}`, `Curve y = ${p.expr} with ${vals}. Stars: ${stars}.${rocks ? ` Rocks at ${rocks}.` : ''}`);
  },
  validateState: (s, p) => p.params.flatMap((q) => (s.values[q.id] >= q.min - 1e-6 && s.values[q.id] <= q.max + 1e-6 ? [] : [`${q.id} out of range`])),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    try {
      parseMath(p.expr, ['x', ...p.params.map((q) => q.id)]);
    } catch (e) {
      return [{ level: 'error', code: 'curve.expr', message: (e as Error).message }];
    }
    const n = p.params.reduce((k, q) => k * (Math.round((q.max - q.min) / q.step) + 1), 1);
    if (n > 70000) issues.push({ level: 'error', code: 'curve.fine', message: t(locale, `${n} Reglerstellungen sind zu viele.`, `${n} slider positions are too many.`) });
    if (p.stars.some((s) => s.x < p.x[0] || s.x > p.x[1] || s.y < p.y[0] || s.y > p.y[1])) issues.push({ level: 'error', code: 'curve.star', message: t(locale, 'Ein Stern liegt außerhalb des Bildes.', 'A star lies outside the picture.') });
    return issues;
  },
  secret(p) {
    const s = curveSolve(p);
    return s ? Object.entries(s.values).map(([k, v]) => `${k} = ${v}`) : [];
  },
};
