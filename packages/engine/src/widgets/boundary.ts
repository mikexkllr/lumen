import { z } from 'zod';
import { t, type WidgetDefinition } from './types.ts';

/** A binary classifier on a 10 by 8 grid. The line itself belongs to the upper
 * class. Integer cross-products keep the verdict exact even on a sloping line. */
const height = z.number().int().min(0).max(8);
const point = z.tuple([z.number().int().min(1).max(9), z.number().int().min(1).max(7)]);
const Params = z.object({
  triangles: z.array(point).min(1).max(10),
  circles: z.array(point).min(1).max(10),
  flat: z.boolean().default(false),
  start: z.tuple([height, height]).default([1, 1]),
  errors: z.number().int().min(0).max(4).default(0),
}).strict().refine((p) => !p.flat || p.start[0] === p.start[1], 'A horizontal line needs equal heights')
  .refine((p) => new Set([...p.triangles, ...p.circles].map(String)).size === p.triangles.length + p.circles.length, 'Overlapping points');

export type BoundaryParams = z.infer<typeof Params>;
export interface BoundaryState { left: number; right: number }
type Action = { type: 'set'; side: 'left' | 'right'; value: number } | { type: 'reset' };

export function boundaryScore(s: BoundaryState, p: BoundaryParams) {
  const above = ([x, y]: [number, number]) => 10 * y >= (10 - x) * s.left + x * s.right;
  const hits = [...p.triangles.map(above), ...p.circles.map((q) => !above(q))];
  const errors = hits.filter((v) => !v).length;
  return { hits, errors, won: errors <= p.errors };
}

function bestLine(p: BoundaryParams) {
  let best: BoundaryState | null = null;
  let least = Infinity;
  for (let left = 0; left <= 8; left++) for (let right = 0; right <= 8; right++) {
    if (p.flat && left !== right) continue;
    const { errors } = boundaryScore({ left, right }, p);
    if (errors <= p.errors && errors < least) {
      best = { left, right };
      least = errors;
    }
  }
  return best;
}

const start = (p: BoundaryParams) => ({ left: p.start[0], right: p.start[1] });
export const boundaryWidget: WidgetDefinition<BoundaryParams, BoundaryState, Action> = {
  kind: 'boundary',
  title: { de: 'Trennlinie', en: 'Decision boundary' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: start,
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.type !== 'set' || (a.side !== 'left' && a.side !== 'right') || !height.safeParse(a.value).success) return s;
    return p.flat ? { left: a.value, right: a.value } : { ...s, [a.side]: a.value };
  },
  actions: (s, p) => (['left', 'right'] as const).flatMap((side) => p.flat && side === 'right' ? [] :
    [s[side] - 1, s[side] + 1].filter((v) => v >= 0 && v <= 8).map((value) => ({ type: 'set' as const, side, value }))),
  isSolved: (s, p) => boundaryScore(s, p).won,
  outcome: (s, p) => boundaryScore(s, p).won ? 'won' : null,
  isAnswered: (s, p) => s.left !== p.start[0] || s.right !== p.start[1],
  solve: bestLine,
  scope(s, p) {
    const { errors } = boundaryScore(s, p);
    return { ...s, errors, hits: p.circles.length + p.triangles.length - errors };
  },
  diagnose: (s, _a, p, l) => boundaryScore(s, p).hits.slice(0, p.triangles.length).includes(false)
    ? t(l, 'Unter der Linie liegt noch ein Dreieck. Senke die Linie dort ab.', 'There is a triangle below the line. Lower the line there.')
    : t(l, 'Ein Kreis liegt auf oder über der Linie. Hebe sie dort an.', 'A circle is on or above the line. Raise the line there.'),
  describe(s, p, l) {
    const { hits, errors } = boundaryScore(s, p);
    const list = [...p.triangles, ...p.circles].map(([x, y], i) => `(${x},${y})${hits[i] ? '' : t(l, ' falsch', ' wrong')}`);
    const up = list.slice(0, p.triangles.length).join(', ');
    const down = list.slice(p.triangles.length).join(', ');
    return t(l, `Linie von (0,${s.left}) bis (10,${s.right}). Dreiecke darauf oder darüber: ${up}. Kreise darunter: ${down}. Fehler: ${errors}, erlaubt: ${p.errors}.`,
      `Line from (0,${s.left}) to (10,${s.right}). Triangles on or above: ${up}. Circles below: ${down}. Errors: ${errors}, allowed: ${p.errors}.`);
  },
  validateState: (s, p) => height.safeParse(s.left).success && height.safeParse(s.right).success && (!p.flat || s.left === s.right) ? [] : ['invalid boundary'],
  lint: (p, _a, l) => bestLine(p) ? [] : [{ level: 'error', code: 'boundary.line', message: t(l, 'Keine passende Trennlinie.', 'No suitable boundary.') }],
};
