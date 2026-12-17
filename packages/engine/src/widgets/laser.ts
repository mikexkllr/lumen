import { z } from 'zod';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Laserlabor": turn mirrors until the beam reaches every target. The law of reflection as
 * a puzzle. Map: `.` empty, `#` wall, `>` `<` `^` `v` laser, `T` target, `/` `\` fixed
 * mirror, `?` a holder the learner can put a mirror in, `+` beam splitter (half goes
 * straight on, half turns right-angled like at `/`).
 */
const Params = z.object({
  map: z.array(z.string().min(3).max(10)).min(3).max(10),
  /** Mirrors at hand (default: as many as there are holders). */
  mirrors: z.number().int().min(1).max(9).optional(),
});

export type LaserParams = z.infer<typeof Params>;
export type Mirror = '/' | '\\';
export interface LaserState {
  set: Record<string, Mirror>;
}
export type LaserAction = { type: 'turn'; at: string } | { type: 'reset' };

type Dir = 0 | 1 | 2 | 3; // right, down, left, up
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const SOURCE: Record<string, Dir> = { '>': 0, v: 1, '<': 2, '^': 3 };
const SLASH: Dir[] = [3, 2, 1, 0];
const BACK: Dir[] = [1, 0, 3, 2];

const cellsOf = (p: LaserParams, f: (c: string) => boolean) => p.map.flatMap((row, y) => [...row].flatMap((c, x) => (f(c) ? [{ x, y, c }] : [])));
export const laserSlots = (p: LaserParams) => cellsOf(p, (c) => c === '?').map(({ x, y }) => `${x},${y}`);
export const laserTargets = (p: LaserParams) => cellsOf(p, (c) => c === 'T').map(({ x, y }) => `${x},${y}`);

export interface LaserBeam {
  /** Corner points in squares (centre of the square = whole number). */
  points: [number, number][];
}

/** Traces every beam; returns the paths to draw and the targets that are lit. */
export function laserTrace(p: LaserParams, set: Record<string, Mirror>): { beams: LaserBeam[]; lit: Set<string> } {
  const lit = new Set<string>();
  const beams: LaserBeam[] = [];
  const seen = new Set<string>();
  const todo: { x: number; y: number; d: Dir }[] = cellsOf(p, (c) => c in SOURCE).map(({ x, y, c }) => ({ x, y, d: SOURCE[c] }));
  while (todo.length) {
    let { x, y, d } = todo.pop()!;
    const points: [number, number][] = [[x, y]];
    for (;;) {
      const key = `${x},${y},${d}`;
      if (seen.has(key)) break;
      seen.add(key);
      x += STEP[d][0];
      y += STEP[d][1];
      const c = p.map[y]?.[x];
      if (c === undefined || c === '#' || c in SOURCE) {
        points.push([x - STEP[d][0] * 0.5, y - STEP[d][1] * 0.5]);
        break;
      }
      if (c === 'T') lit.add(`${x},${y}`);
      if (c === '+') {
        points.push([x, y]);
        todo.push({ x, y, d: SLASH[d] });
        continue;
      }
      const m = c === '/' || c === '\\' ? c : set[`${x},${y}`];
      if (m) {
        points.push([x, y]);
        d = m === '/' ? SLASH[d] : BACK[d];
      }
    }
    if (points.length > 1) beams.push({ points });
  }
  return { beams, lit };
}

export const laserMirrors = (p: LaserParams) => p.mirrors ?? laserSlots(p).length;
const solved = (p: LaserParams, set: Record<string, Mirror>) => laserTrace(p, set).lit.size === laserTargets(p).length;

export function laserSolve(p: LaserParams): LaserState | null {
  const slots = laserSlots(p);
  const max = laserMirrors(p);
  // fewest mirrors first
  for (let n = 0; n <= max; n++) {
    const walk = (i: number, left: number, set: Record<string, Mirror>): Record<string, Mirror> | null => {
      if (!left) return solved(p, set) ? set : null;
      if (slots.length - i < left) return null;
      for (const m of ['/', '\\'] as const) {
        const r = walk(i + 1, left - 1, { ...set, [slots[i]]: m });
        if (r) return r;
      }
      return walk(i + 1, left, set);
    };
    const r = walk(0, n, {});
    if (r) return { set: r };
  }
  return null;
}

export const laserWidget: WidgetDefinition<LaserParams, LaserState, LaserAction> = {
  kind: 'laser',
  title: { de: 'Laserlabor', en: 'Laser lab' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: () => ({ set: {} }),
  applyAction(s, a, p) {
    if (a.type === 'reset') return { set: {} };
    if (!laserSlots(p).includes(a.at)) return s;
    const now = s.set[a.at];
    if (!now && Object.keys(s.set).length >= laserMirrors(p)) return s;
    const { [a.at]: _old, ...rest } = s.set;
    return { set: now === '\\' ? rest : { ...rest, [a.at]: now === '/' ? '\\' : '/' } };
  },
  actions: (s, p) => laserSlots(p).filter((at) => s.set[at] || Object.keys(s.set).length < laserMirrors(p)).map((at) => ({ type: 'turn' as const, at })),
  outcome: (s, p) => (solved(p, s.set) ? 'won' : null),
  isAnswered: (s) => Object.keys(s.set).length > 0,
  isSolved: (s, p) => solved(p, s.set),
  diagnose: (s, _a, p, locale) => t(locale, `${laserTrace(p, s.set).lit.size} von ${laserTargets(p).length} Zielen leuchten. Geh den Strahl rückwärts: Aus welcher Richtung kann er das Ziel treffen?`, `${laserTrace(p, s.set).lit.size} of ${laserTargets(p).length} targets are lit. Follow the beam backwards: from which side can it reach the target?`),
  solve: (p) => laserSolve(p),
  scope: (s, p) => ({ lit: laserTrace(p, s.set).lit.size, mirrors: Object.keys(s.set).length }),
  describe(s, p, locale) {
    const { lit } = laserTrace(p, s.set);
    const set = Object.entries(s.set).map(([at, m]) => { const [x, y] = at.split(',').map(Number); return `${t(locale, 'Spalte', 'column')} ${x + 1}, ${t(locale, 'Zeile', 'row')} ${y + 1}: ${m}`; }).join('; ');
    return t(locale, `Laserlabor. ${lit.size} von ${laserTargets(p).length} Zielen leuchten. Spiegel: ${set || 'keiner'} (höchstens ${laserMirrors(p)}).`, `Laser lab. ${lit.size} of ${laserTargets(p).length} targets are lit. Mirrors: ${set || 'none'} (at most ${laserMirrors(p)}).`);
  },
  validateState: (s, p) => (Object.keys(s.set).length <= laserMirrors(p) ? [] : ['too many mirrors']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (!cellsOf(p, (c) => c in SOURCE).length || !laserTargets(p).length) issues.push({ level: 'error', code: 'laser.map', message: t(locale, 'Die Karte braucht einen Laser (> < ^ v) und ein Ziel (T).', 'The map needs a laser (> < ^ v) and a target (T).') });
    if (new Set(p.map.map((r) => r.length)).size > 1 || cellsOf(p, (c) => !'.#><^vT/\\?+'.includes(c)).length) issues.push({ level: 'error', code: 'laser.map', message: t(locale, 'Ungültige Karte: gleich lange Zeilen aus . # > < ^ v T / \\ ? +', 'Invalid map: rows of equal length made of . # > < ^ v T / \\ ? +') });
    if (laserSlots(p).length > 9) issues.push({ level: 'error', code: 'laser.slots', message: t(locale, 'Höchstens 9 Halterungen.', 'At most 9 holders.') });
    return issues;
  },
};
