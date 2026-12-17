import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Vektor-Rennen" (the paper game Racetrack): every turn the velocity changes by at most
 * one square in each direction, then the craft moves by its velocity. Speed has to be
 * built up and braked away – Newton's first two laws on squared paper. With `gravity` it
 * becomes a landing.
 *
 * Map: `.` free, `#` wall, `S` start, `F` finish, `*` star to collect.
 */
const Params = z.object({
  map: z.array(z.string().min(4).max(16)).min(3).max(14),
  maxMoves: z.number().int().min(2).max(30).default(14),
  /** Pulls the velocity down by this much every turn. */
  gravity: z.number().int().min(0).max(1).default(0),
  /** The finish only counts at this speed or slower (largest component). */
  landing: z.number().int().min(0).max(4).optional(),
  velocity: z.tuple([z.number().int(), z.number().int()]).default([0, 0]),
});

export type RacerParams = z.infer<typeof Params>;
export interface RacerState {
  path: [number, number][];
  vel: [number, number];
  stars: string[];
  end: 'won' | 'crash' | 'late' | null;
}
export type RacerAction = { type: 'push'; ax: number; ay: number } | { type: 'undo' } | { type: 'reset' };

const at = (p: RacerParams, x: number, y: number) => p.map[y]?.[x] ?? '#';
const cells = (p: RacerParams, ch: string) => p.map.flatMap((row, y) => [...row].flatMap((c, x) => (c === ch ? [[x, y] as [number, number]] : [])));

/** Squares a straight move touches, in order (without the first). */
export function racerLine(a: readonly [number, number], b: readonly [number, number]): [number, number][] {
  const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 4;
  const out: [number, number][] = [];
  for (let i = 1; i <= n; i++) {
    const c: [number, number] = [Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n)];
    const last = out[out.length - 1] ?? a;
    if (c[0] !== last[0] || c[1] !== last[1]) out.push(c);
  }
  return out;
}

const start = (p: RacerParams): RacerState => ({ path: [cells(p, 'S')[0] ?? [0, 0]], vel: [p.velocity[0], p.velocity[1]], stars: [], end: null });

export const racerStars = (p: RacerParams) => cells(p, '*').length;

/** Velocity after a push, gravity included (y points down on the map). */
export const racerVelocity = (p: RacerParams, s: RacerState, ax: number, ay: number): [number, number] => [s.vel[0] + ax, s.vel[1] + ay + p.gravity];

function push(p: RacerParams, s: RacerState, ax: number, ay: number): RacerState {
  const vel = racerVelocity(p, s, ax, ay);
  const from = s.path[s.path.length - 1];
  const to: [number, number] = [from[0] + vel[0], from[1] + vel[1]];
  const stars = [...s.stars];
  const all = racerStars(p);
  let end: RacerState['end'] = null;
  let stop = to;
  for (const c of racerLine(from, to)) {
    const ch = at(p, c[0], c[1]);
    if (ch === '#') {
      end = 'crash';
      stop = c;
      break;
    }
    if (ch === '*' && !stars.includes(c.join())) stars.push(c.join());
    if (ch === 'F' && stars.length === all) {
      end = p.landing !== undefined && Math.max(Math.abs(vel[0]), Math.abs(vel[1])) > p.landing ? 'crash' : 'won';
      stop = c;
      break;
    }
  }
  const path = [...s.path, stop];
  if (!end && path.length - 1 >= p.maxMoves) end = 'late';
  return { path, vel, stars, end };
}

export function racerSolve(p: RacerParams): RacerState | null {
  const r = shortest<RacerState, RacerAction>(start(p), {
    actions: (s) => racerWidget.actions!(s, p),
    apply: (s, a) => racerWidget.applyAction(s, a, p),
    goal: (s) => s.end === 'won',
    key: (s) => (s.end && s.end !== 'won' ? 'x' : `${s.path[s.path.length - 1]}|${s.vel}|${s.stars.length < 2 ? s.stars : [...s.stars].sort()}|${s.end}`),
    maxNodes: 120000,
  });
  return r?.state ?? null;
}

export const racerWidget: WidgetDefinition<RacerParams, RacerState, RacerAction> = {
  kind: 'racer',
  title: { de: 'Vektor-Rennen', en: 'Vector race' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.type === 'undo') {
      if (s.path.length < 2) return s;
      // replay without the last push: velocities follow from the squares visited
      let r = start(p);
      for (let i = 1; i < s.path.length - 1; i++) {
        const vx = s.path[i][0] - s.path[i - 1][0];
        const vy = s.path[i][1] - s.path[i - 1][1];
        r = push(p, r, vx - r.vel[0], vy - r.vel[1] - p.gravity);
      }
      return r;
    }
    if (s.end || ![-1, 0, 1].includes(a.ax) || ![-1, 0, 1].includes(a.ay)) return s;
    return push(p, s, a.ax, a.ay);
  },
  actions(s) {
    if (s.end) return [];
    return [-1, 0, 1].flatMap((ax) => [-1, 0, 1].map((ay) => ({ type: 'push' as const, ax, ay })));
  },
  outcome: (s) => (s.end === 'won' ? 'won' : s.end ? 'lost' : null),
  isAnswered: (s) => s.end !== null,
  isSolved: (s) => s.end === 'won',
  diagnose(s, _a, p, locale) {
    if (s.end === 'late') return t(locale, `${p.maxMoves} Züge sind vorbei. Gib auf freier Strecke mehr Gas und bremse rechtzeitig.`, `${p.maxMoves} moves are over. Speed up where the way is free and brake in time.`);
    if (p.landing !== undefined) return t(locale, 'Zu schnell oder daneben. Bremse früh: Pro Zug ändert sich das Tempo nur um 1.', 'Too fast or off target. Brake early: the velocity changes by only 1 per move.');
    return t(locale, 'Zusammenstoß! Bei Tempo 3 brauchst du drei Züge zum Anhalten. Bremse also schon vor der Kurve.', 'Crash! At speed 3 you need three moves to stop. So brake before the bend.');
  },
  solve: (p) => racerSolve(p),
  scope: (s) => ({ moves: s.path.length - 1, speed: Math.max(Math.abs(s.vel[0]), Math.abs(s.vel[1])), stars: s.stars.length }),
  describe(s, p, locale) {
    const [x, y] = s.path[s.path.length - 1];
    const f = cells(p, 'F')[0] ?? [0, 0];
    const all = racerStars(p);
    const end = s.end === 'won' ? t(locale, ' Ziel erreicht.', ' Finish reached.') : s.end === 'crash' ? t(locale, ' Zusammenstoß.', ' Crash.') : s.end === 'late' ? t(locale, ' Zeit vorbei.', ' Out of time.') : '';
    return t(locale, `Vektor-Rennen. Position Spalte ${x + 1}, Zeile ${y + 1}; Ziel Spalte ${f[0] + 1}, Zeile ${f[1] + 1}. Geschwindigkeit ${s.vel[0]} nach rechts, ${s.vel[1]} nach unten.${p.gravity ? ' Schwerkraft zieht nach unten.' : ''}${all ? ` Sterne ${s.stars.length} von ${all}.` : ''} Zug ${s.path.length - 1} von ${p.maxMoves}.${end}`, `Vector race. Position column ${x + 1}, row ${y + 1}; finish column ${f[0] + 1}, row ${f[1] + 1}. Velocity ${s.vel[0]} to the right, ${s.vel[1]} down.${p.gravity ? ' Gravity pulls down.' : ''}${all ? ` Stars ${s.stars.length} of ${all}.` : ''} Move ${s.path.length - 1} of ${p.maxMoves}.${end}`);
  },
  validateState: (s, p) => (s.path.length - 1 <= p.maxMoves ? [] : ['too many moves']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (cells(p, 'S').length !== 1 || cells(p, 'F').length < 1) issues.push({ level: 'error', code: 'racer.map', message: t(locale, 'Die Karte braucht genau ein S und mindestens ein F.', 'The map needs exactly one S and at least one F.') });
    if (new Set(p.map.map((r) => r.length)).size > 1) issues.push({ level: 'error', code: 'racer.map', message: t(locale, 'Alle Zeilen der Karte müssen gleich lang sein.', 'All rows of the map must have the same length.') });
    return issues;
  },
};
