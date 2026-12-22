import { z } from 'zod';
import { t, type WidgetDefinition } from './types.ts';

/** A series circuit. Each tile has exactly two terminals, so there is no branching
 * and the only possible closed circuit through the battery also includes the lamp.
 * An ideal diode conducts in the direction of its arrow. Rows are one-based in YAML. */
const Params = z.object({
  map: z.array(z.string().regex(/^[.─│└┌┐┘→↓←↑]{2,5}$/)).min(1).max(5),
  source: z.number().int().positive().default(1),
  lamp: z.number().int().positive().default(1),
}).strict().refine((p) => p.source <= p.map.length && p.lamp <= p.map.length && p.map.every((r) => r.length === p.map[0].length), 'Check row lengths and terminal rows');

export type WiresParams = z.infer<typeof Params>;
export interface WiresState { rows: string[] }
type Action = { type: 'turn'; row: number; col: number } | { type: 'reset' };

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const bends = '┌┐┘└';
const arrows = '→↓←↑';
const rotations = (ch: string) => ['─│', bends, arrows].find((r) => r.includes(ch)) ?? '.';

/** Directions point out of the cell. For a diode the first port is the inlet. */
export function wirePorts(ch: string): number[] {
  if (ch === '.') return [];
  const group = rotations(ch);
  const i = group.indexOf(ch);
  return group === arrows ? [(i + 2) % 4, i] : [i, (i + (group === bends ? 1 : 2)) % 4];
}

export function wireLabel(ch: string, locale: string): string {
  const names = locale.startsWith('de') ? ['rechts', 'unten', 'links', 'oben'] : ['right', 'down', 'left', 'up'];
  const [a, b] = wirePorts(ch);
  return arrows.includes(ch) ? t(locale, 'Diode nach ', 'diode pointing ') + names[b] : t(locale, 'Draht ', 'wire ') + names[a] + ' – ' + names[b];
}

function rotate(s: WiresState, row: number, col: number, ch: string): WiresState {
  const rows = [...s.rows];
  rows[row] = rows[row].slice(0, col) + ch + rows[row].slice(col + 1);
  return { rows };
}

/** Follow the connection from +. When solving, only try orientations that accept
 * the incoming wire, backtracking at a gap, a cycle, or the wrong edge. */
export function traceWires(s: WiresState, p: WiresParams, solve = false) {
  const width = p.map[0].length;
  const connected = new Set<number>();
  let blocked = false;
  function walk(x: number, y: number, incoming: number, state: WiresState): WiresState | null {
    if (x === width && y === p.lamp - 1) return state;
    const ch = state.rows[y]?.[x];
    const index = y * width + x;
    if (!ch || ch === '.' || connected.has(index)) return null;
    for (const piece of solve ? rotations(ch) : ch) {
      const [a, b] = wirePorts(piece);
      if (incoming !== a && incoming !== b) continue;
      if (arrows.includes(piece) && incoming === b) {
        blocked = true;
        continue;
      }
      const out = incoming === a ? b : a;
      connected.add(index);
      const next = piece === ch ? state : rotate(state, y, x, piece);
      const result = walk(x + DX[out], y + DY[out], (out + 2) % 4, next);
      if (result || !solve) return result;
      connected.delete(index);
    }
    return null;
  }
  const solution = walk(0, p.source - 1, 2, s);
  return { connected, blocked: !solution && blocked, solution };
}

const start = (p: WiresParams) => ({ rows: p.map });
const solved = (s: WiresState, p: WiresParams) => !!traceWires(s, p).solution;

export const wiresWidget: WidgetDefinition<WiresParams, WiresState, Action> = {
  kind: 'wires',
  title: { de: 'Stromwerkstatt', en: 'Circuit workshop' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: start,
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.type !== 'turn' || !Number.isInteger(a.row) || !Number.isInteger(a.col)) return s;
    const ch = s.rows[a.row]?.[a.col];
    if (!ch || ch === '.') return s;
    const group = rotations(ch);
    return rotate(s, a.row, a.col, group[(group.indexOf(ch) + 1) % group.length]);
  },
  actions: (s) => s.rows.flatMap((r, row) => [...r].flatMap((ch, col) => ch === '.' ? [] : [{ type: 'turn' as const, row, col }])),
  outcome: (s, p) => solved(s, p) ? 'won' : null,
  isSolved: solved,
  isAnswered: (s, p) => s.rows.some((r, i) => r !== p.map[i]),
  solve: (p) => traceWires(start(p), p, true).solution,
  diagnose: (s, _a, p, l) => traceWires(s, p).blocked
    ? t(l, 'Eine Diode sperrt. Folge dem Weg vom Pluspol und prüfe die Pfeile.', 'A diode is blocking the path. Check the arrows starting from positive.')
    : t(l, 'Folge dem markierten Weg ab Plus. Wo ist die erste Lücke?', 'Follow the highlighted path from positive. Where is the first gap?'),
  scope(s, p) {
    const { connected, blocked, solution } = traceWires(s, p);
    return { connected: connected.size, blocked, lit: !!solution };
  },
  describe(s, p, l) {
    const { connected, blocked, solution } = traceWires(s, p);
    const tiles = s.rows.flatMap((r, y) => [...r].flatMap((ch, x) => ch === '.' ? [] : [`${y + 1}/${x + 1} ${wireLabel(ch, l)}`])).join(', ');
    return t(l, `Plus links in Zeile ${p.source}, Lampe rechts in Zeile ${p.lamp}. ${connected.size} Teile verbunden. ${solution ? 'Lampe an.' : blocked ? 'Diode sperrt.' : 'Kreis offen.'} Zeile/Spalte: ${tiles}.`,
      `Positive on the left in row ${p.source}, lamp on the right in row ${p.lamp}. ${connected.size} tiles connected. ${solution ? 'Lamp on.' : blocked ? 'Diode blocking.' : 'Open circuit.'} Row/column: ${tiles}.`);
  },
  validateState: (s, p) => s.rows.length === p.map.length && s.rows.every((r, y) => r.length === p.map[y].length && [...r].every((ch, x) => rotations(p.map[y][x]).includes(ch))) ? [] : ['wire tile changed'],
  lint: (p, _a, l) => traceWires(start(p), p, true).solution ? [] : [{ level: 'error', code: 'wires.path', message: t(l, 'Kein Weg zur Lampe.', 'No path to the lamp.') }],
};
