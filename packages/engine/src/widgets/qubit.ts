import { z } from 'zod';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Quantenlabor": build a small quantum circuit gate by gate and watch the amplitudes.
 * The state vector is computed exactly (up to 3 qubits), so superposition, interference
 * and entanglement are not a story but something to steer.
 */
const GATES = ['H', 'X', 'Z', 'S', 'CX', 'CZ'] as const;
const Params = z.object({
  qubits: z.number().int().min(1).max(3).default(1),
  gates: z.array(z.enum(GATES)).min(1).max(6),
  /** The circuit that makes the wanted state, e.g. ["H 0", "CX 0 1"] – only its result is shown. */
  target: z.array(z.string()).min(1).max(8),
  /** Gates already in place at the start. */
  start: z.array(z.string()).max(6).default([]),
  maxGates: z.number().int().min(1).max(8).default(5),
  /** Only the probabilities have to match, not the signs. */
  onlyChances: z.boolean().default(false),
});

export type QubitParams = z.infer<typeof Params>;
export interface QubitState {
  ops: string[];
}
export type QubitAction = { type: 'add'; op: string } | { type: 'undo' } | { type: 'reset' };
export type Amp = [number, number];

/** Applies gates like "H 0" or "CX 0 1" (control first) to |0…0⟩. Qubit 0 is the leftmost digit. */
export function qubitRun(n: number, ops: readonly string[]): Amp[] {
  const N = 2 ** n;
  let v: Amp[] = Array.from({ length: N }, (_x, i) => (i === 0 ? [1, 0] : [0, 0]));
  const bit = (i: number, q: number) => (i >> (n - 1 - q)) & 1;
  const flip = (i: number, q: number) => i ^ (1 << (n - 1 - q));
  for (const op of ops) {
    const [g, a, b] = op.split(' ');
    const q = Number(a);
    const r = Number(b);
    if (g === 'X') v = v.map((_x, i) => v[flip(i, q)]);
    else if (g === 'Z') v = v.map((x, i) => (bit(i, q) ? [-x[0], -x[1]] : x));
    else if (g === 'S') v = v.map((x, i) => (bit(i, q) ? [-x[1], x[0]] : x));
    else if (g === 'CX') v = v.map((x, i) => (bit(i, q) ? v[flip(i, r)] : x));
    else if (g === 'CZ') v = v.map((x, i) => (bit(i, q) && bit(i, r) ? [-x[0], -x[1]] : x));
    else if (g === 'H') {
      v = v.map((x, i) => {
        const y = v[flip(i, q)];
        const s = bit(i, q) ? -1 : 1;
        return [(s * x[0] + y[0]) * Math.SQRT1_2, (s * x[1] + y[1]) * Math.SQRT1_2];
      });
    }
  }
  return v.map(([re, im]) => [Math.round(re * 1e9) / 1e9 + 0, Math.round(im * 1e9) / 1e9 + 0]);
}

/** Same physical state: equal up to a common phase that nobody can measure. */
export function qubitSame(a: readonly Amp[], b: readonly Amp[], onlyChances = false): boolean {
  if (onlyChances) return a.every((x, i) => Math.abs(x[0] ** 2 + x[1] ** 2 - b[i][0] ** 2 - b[i][1] ** 2) < 1e-6);
  let re = 0;
  let im = 0;
  a.forEach((x, i) => {
    re += x[0] * b[i][0] + x[1] * b[i][1];
    im += x[0] * b[i][1] - x[1] * b[i][0];
  });
  return Math.abs(re * re + im * im - 1) < 1e-6;
}

const two = (g: string) => g === 'CX' || g === 'CZ';
export function qubitOps(p: QubitParams): string[] {
  const qs = Array.from({ length: p.qubits }, (_v, i) => i);
  return p.gates.flatMap((g) => (two(g) ? qs.flatMap((a) => qs.filter((b) => b !== a && (g === 'CX' || b > a)).map((b) => `${g} ${a} ${b}`)) : qs.map((q) => `${g} ${q}`)));
}

const start = (p: QubitParams): QubitState => ({ ops: [...p.start] });
const goal = (p: QubitParams) => qubitRun(p.qubits, p.target);
const solved = (s: QubitState, p: QubitParams) => qubitSame(qubitRun(p.qubits, s.ops), goal(p), p.onlyChances);

/** Breadth-first over circuits, forgetting those that lead to a state already seen. */
export function qubitSolve(p: QubitParams): QubitState | null {
  const ops = qubitOps(p);
  const key = (o: readonly string[]) => {
    const v = qubitRun(p.qubits, o);
    const i = v.findIndex((x) => Math.hypot(x[0], x[1]) > 1e-6);
    const r = Math.hypot(v[i][0], v[i][1]);
    const [c, s] = [v[i][0] / r, -v[i][1] / r];
    return v.map((x) => `${(x[0] * c - x[1] * s).toFixed(4)},${(x[0] * s + x[1] * c).toFixed(4)}`).join(';').replace(/-0\.0000/g, '0.0000');
  };
  let front = [start(p).ops];
  const seen = new Set([key(front[0])]);
  for (let d = front[0].length; d < p.maxGates + p.start.length; d++) {
    const next: string[][] = [];
    for (const f of front) for (const op of ops) {
      const o = [...f, op];
      if (solved({ ops: o }, p)) return { ops: o };
      const k = key(o);
      if (seen.has(k)) continue;
      seen.add(k);
      next.push(o);
    }
    front = next;
  }
  return null;
}

const ketName = (i: number, n: number) => i.toString(2).padStart(n, '0');
const ampText = ([re, im]: Amp) => {
  const f = (x: number) => String(Math.round(x * 100) / 100);
  if (Math.abs(im) < 1e-6) return f(re);
  if (Math.abs(re) < 1e-6) return `${f(im)}i`;
  return `${f(re)}${im < 0 ? '−' : '+'}${f(Math.abs(im))}i`;
};

export const qubitWidget: WidgetDefinition<QubitParams, QubitState, QubitAction> = {
  kind: 'qubit',
  title: { de: 'Quantenlabor', en: 'Quantum lab' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.type === 'undo') return s.ops.length > p.start.length ? { ops: s.ops.slice(0, -1) } : s;
    return s.ops.length < p.start.length + p.maxGates && qubitOps(p).includes(a.op) ? { ops: [...s.ops, a.op] } : s;
  },
  actions: (s, p) => (s.ops.length < p.start.length + p.maxGates ? qubitOps(p).map((op) => ({ type: 'add' as const, op })) : []),
  outcome: (s, p) => (solved(s, p) ? 'won' : null),
  isAnswered: (s, p) => s.ops.length > p.start.length,
  isSolved: (s, p) => solved(s, p),
  diagnose(s, _a, p, locale) {
    if (!p.onlyChances && qubitSame(qubitRun(p.qubits, s.ops), goal(p), true)) return t(locale, 'Die Wahrscheinlichkeiten stimmen schon – nur ein Vorzeichen ist anders. Das ändert Z.', 'The probabilities already match – only a sign differs. Z changes that.');
    return t(locale, 'Vergleich die Balken: Wo ist Wahrscheinlichkeit zu viel, wo fehlt sie? H teilt auf, X tauscht.', 'Compare the bars: where is too much probability, where is it missing? H splits, X swaps.');
  },
  solve: (p) => qubitSolve(p),
  scope: (s, p) => ({ gates: s.ops.length, chances: qubitRun(p.qubits, s.ops).map((x) => Math.round((x[0] ** 2 + x[1] ** 2) * 1000) / 1000) }),
  describe(s, p, locale) {
    const line = (v: Amp[]) => v.map((x, i) => (Math.hypot(x[0], x[1]) > 1e-6 ? `${ampText(x)} |${ketName(i, p.qubits)}⟩` : null)).filter(Boolean).join(', ');
    return t(locale, `Quantenschaltung mit ${p.qubits} Qubit${p.qubits > 1 ? 's' : ''}. Gatter: ${s.ops.join(', ') || 'keins'}. Zustand: ${line(qubitRun(p.qubits, s.ops))}. Ziel: ${line(goal(p))}.`, `Quantum circuit with ${p.qubits} qubit${p.qubits > 1 ? 's' : ''}. Gates: ${s.ops.join(', ') || 'none'}. State: ${line(qubitRun(p.qubits, s.ops))}. Target: ${line(goal(p))}.`);
  },
  validateState(s, p) {
    const total = qubitRun(p.qubits, s.ops).reduce((n, x) => n + x[0] ** 2 + x[1] ** 2, 0);
    return Math.abs(total - 1) < 1e-6 ? [] : ['not normalised'];
  },
  lint(p, _a, locale) {
    const ok = (op: string) => {
      const [g, ...qs] = op.split(' ');
      return (GATES as readonly string[]).includes(g) && qs.length === (two(g) ? 2 : 1) && qs.every((q) => /^[0-2]$/.test(q) && Number(q) < p.qubits) && new Set(qs).size === qs.length;
    };
    return [...p.target, ...p.start].every(ok) ? [] : [{ level: 'error', code: 'qubit.op', message: t(locale, 'Gatter schreibt man so: "H 0", "CX 0 1".', 'Gates are written like "H 0", "CX 0 1".') } as LintIssue];
  },
};
