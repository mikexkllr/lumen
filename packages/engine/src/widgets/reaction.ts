import { z } from 'zod';
import { gcd } from '../math.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/** Balancing a chemical equation: as many atoms of every element on the right as on the left. */
const Params = z.object({
  left: z.array(z.string().min(1).max(14)).min(1).max(4),
  right: z.array(z.string().min(1).max(14)).min(1).max(4),
  max: z.number().int().min(2).max(20).default(9),
  /** Coefficients to start with (left to right); 1 when left out. */
  start: z.array(z.number().int().min(1)).optional(),
  /** Names under the formulas. */
  names: z.record(z.string(), z.string()).optional(),
});

export type ReactionParams = z.infer<typeof Params>;
export interface ReactionState {
  n: number[];
}
export type ReactionAction = { type: 'set'; i: number; n: number } | { type: 'reset' };

/** Atoms of a formula such as Fe2(SO4)3 or SO4^2-; the charge is counted as "±". */
export function atomsOf(formula: string): Record<string, number> {
  const [body, charge] = formula.split('^');
  const out: Record<string, number> = {};
  let i = 0;
  const read = (): Record<string, number> => {
    const acc: Record<string, number> = {};
    const add = (m: Record<string, number>, k: number) => {
      for (const [el, n] of Object.entries(m)) acc[el] = (acc[el] ?? 0) + n * k;
    };
    const count = () => {
      const m = /^\d+/.exec(body.slice(i));
      if (m) i += m[0].length;
      return m ? Number(m[0]) : 1;
    };
    while (i < body.length) {
      if (body[i] === '(') {
        i++;
        const inner = read();
        add(inner, count());
      } else if (body[i] === ')') {
        i++;
        return acc;
      } else {
        const m = /^[A-Z][a-z]?|^e/.exec(body.slice(i));
        if (!m) throw new Error(`Formel nicht lesbar: ${formula}`);
        i += m[0].length;
        add({ [m[0]]: 1 }, count());
      }
    }
    return acc;
  };
  for (const [el, n] of Object.entries(read())) if (el !== 'e') out[el] = n;
  if (charge) {
    const m = /^(\d*)([+-])$/.exec(charge);
    if (!m) throw new Error(`Ladung nicht lesbar: ${formula}`);
    out['±'] = (m[2] === '+' ? 1 : -1) * Number(m[1] || 1);
  }
  return out;
}

export const reactionSpecies = (p: ReactionParams) => [...p.left, ...p.right];

/** Atoms per element on both sides for the current coefficients. */
export function reactionCounts(p: ReactionParams, n: readonly number[]): { el: string; left: number; right: number }[] {
  const all = reactionSpecies(p);
  const els = [...new Set(all.flatMap((f) => Object.keys(atomsOf(f))))];
  return els.map((el) => {
    let left = 0;
    let right = 0;
    all.forEach((f, i) => {
      const c = (atomsOf(f)[el] ?? 0) * n[i];
      if (i < p.left.length) left += c;
      else right += c;
    });
    return { el, left, right };
  });
}

const balanced = (p: ReactionParams, n: readonly number[]) => reactionCounts(p, n).every((c) => c.left === c.right);
const start = (p: ReactionParams): ReactionState => ({ n: reactionSpecies(p).map((_f, i) => p.start?.[i] ?? 1) });

/** The smallest whole coefficients, found by trying (equations in lessons are short). */
export function reactionSolve(p: ReactionParams): number[] | null {
  const k = reactionSpecies(p).length;
  const all = reactionSpecies(p).map(atomsOf);
  const els = [...new Set(all.flatMap((a) => Object.keys(a)))];
  // the last coefficient of a run follows from the others, so the search stays small
  let found: number[] | null = null;
  for (let top = 1; top <= p.max && !found; top++) {
    const n = Array(k).fill(1);
    const walk = (i: number): boolean => {
      if (i === k) return Math.max(...n) === top && els.every((el) => all.reduce((s, a, j) => s + (j < p.left.length ? 1 : -1) * (a[el] ?? 0) * n[j], 0) === 0);
      for (let v = 1; v <= top; v++) {
        n[i] = v;
        if (walk(i + 1)) return true;
      }
      return false;
    };
    if (walk(0)) found = [...n];
  }
  return found;
}

export const reactionWidget: WidgetDefinition<ReactionParams, ReactionState, ReactionAction> = {
  kind: 'reaction',
  title: { de: 'Reaktionsgleichung ausgleichen', en: 'Balance the equation' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.i < 0 || a.i >= s.n.length) return s;
    return { n: s.n.map((v, i) => (i === a.i ? Math.min(p.max, Math.max(1, Math.round(a.n))) : v)) };
  },
  actions: (s, p) => s.n.flatMap((v, i) => [v > 1 ? { type: 'set' as const, i, n: v - 1 } : null, v < p.max ? { type: 'set' as const, i, n: v + 1 } : null].filter((x): x is { type: 'set'; i: number; n: number } => !!x)),
  outcome: (s, p) => (reactionWidget.isSolved!(s, p) ? 'won' : null),
  isAnswered: () => true,
  isSolved: (s, p) => balanced(p, s.n) && s.n.reduce((a, b) => gcd(a, b)) === 1,
  diagnose(s, _a, p, locale) {
    if (balanced(p, s.n)) return t(locale, 'Ausgeglichen – aber es geht mit kleineren Zahlen. Teile alle durch dieselbe Zahl.', 'Balanced – but smaller numbers work. Divide them all by the same number.');
    const off = reactionCounts(p, s.n).find((c) => c.left !== c.right)!;
    return off.el === '±' ? t(locale, 'Die Ladung links und rechts ist noch verschieden.', 'The charge on the left and right still differs.') : t(locale, `${off.el} passt noch nicht: links ${off.left}, rechts ${off.right}. Nichts verschwindet unterwegs.`, `${off.el} does not match yet: ${off.left} on the left, ${off.right} on the right. Nothing gets lost on the way.`);
  },
  solve(p) {
    const n = reactionSolve(p);
    return n ? { n } : null;
  },
  scope: (s, p) => ({ n: s.n, balanced: balanced(p, s.n) }),
  describe(s, p, locale) {
    const side = (list: string[], from: number) => list.map((f, i) => `${s.n[from + i]} ${f}`).join(' + ');
    const counts = reactionCounts(p, s.n).map((c) => `${c.el} ${c.left}:${c.right}`).join(', ');
    return t(locale, `Reaktionsgleichung: ${side(p.left, 0)} → ${side(p.right, p.left.length)}. Anzahl links zu rechts: ${counts}.`, `Equation: ${side(p.left, 0)} → ${side(p.right, p.left.length)}. Counts left to right: ${counts}.`);
  },
  validateState: (s, p) => (s.n.every((v) => v >= 1 && v <= p.max) ? [] : ['coefficient out of range']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    try {
      reactionSpecies(p).forEach(atomsOf);
    } catch (e) {
      return [{ level: 'error', code: 'reaction.formula', message: (e as Error).message }];
    }
    if (!reactionSolve(p)) issues.push({ level: 'error', code: 'reaction.unbalanced', message: t(locale, 'Diese Gleichung lässt sich nicht ausgleichen.', 'This equation cannot be balanced.') });
    return issues;
  },
  explain(p, locale) {
    const n = reactionSolve(p);
    if (!n) return null;
    const side = (list: string[], from: number) => list.map((f, i) => `${n[from + i] > 1 ? `${n[from + i]} ` : ''}${f}`).join(' + ');
    return t(locale, `Ausgeglichen: ${side(p.left, 0)} → ${side(p.right, p.left.length)}. Von jeder Sorte ist links und rechts gleich viel da.`, `Balanced: ${side(p.left, 0)} → ${side(p.right, p.left.length)}. There is the same amount of every kind on both sides.`);
  },
};
