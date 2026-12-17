import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Umformen" – a proof as a game: start with a row of symbols, apply rules, reach the
 * target. The same small machine plays Hofstadter's MU puzzle, simplifies terms, reduces
 * words in a group, derives sentences from a grammar and runs the lambda calculus of a
 * few symbols.
 *
 * Symbols are separated by spaces. In a rule `?x` stands for one symbol or one bracketed
 * group, `*x` for any run of symbols; `^` pins the start of the row, `$` its end.
 */
const Params = z.object({
  start: z.string().min(1).max(120),
  target: z.string().max(120),
  rules: z.array(z.object({ name: z.string().max(40).optional(), from: z.string().max(80), to: z.string().max(80), both: z.boolean().optional() }).strict()).min(1).max(7),
  /** At most this many steps. */
  maxMoves: z.number().int().min(1).max(20).optional(),
  /** Rows longer than this are refused, so nobody gets lost. */
  maxLength: z.number().int().min(3).max(40).default(18),
  /** What a symbol is called on screen, e.g. { "*": "·" }. */
  show: z.record(z.string(), z.string()).optional(),
});

export type RewriteParams = z.infer<typeof Params>;
export interface RewriteStep {
  rule: number;
  /** Rule used from right to left. */
  back?: boolean;
  at: number;
  len: number;
  before: string[];
}
export interface RewriteState {
  row: string[];
  history: RewriteStep[];
}
export type RewriteAction = { type: 'apply'; rule: number; at: number; back?: boolean } | { type: 'undo' } | { type: 'reset' };

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Length of the term that starts at i: one symbol, or a whole bracketed group. */
function termLength(row: string[], i: number): number {
  const close = OPEN[row[i]];
  if (!close) return Object.values(OPEN).includes(row[i]) ? 0 : 1;
  let depth = 0;
  for (let j = i; j < row.length; j++) {
    if (row[j] === row[i]) depth++;
    else if (row[j] === close && --depth === 0) return j - i + 1;
  }
  return 0;
}

interface Match {
  at: number;
  len: number;
  vars: Record<string, string[]>;
}

function matchAt(row: string[], pat: string[], at: number): Match | null {
  const anchoredEnd = pat[pat.length - 1] === '$';
  const body = pat.filter((x, i) => !(i === 0 && x === '^') && !(i === pat.length - 1 && x === '$'));
  const walk = (i: number, k: number, vars: Record<string, string[]>): { end: number; vars: Record<string, string[]> } | null => {
    if (k === body.length) return !anchoredEnd || i === row.length ? { end: i, vars } : null;
    const sym = body[k];
    if (sym.length > 1 && sym[0] === '?') {
      const n = i < row.length ? termLength(row, i) : 0;
      if (!n) return null;
      const got = row.slice(i, i + n);
      const old = vars[sym];
      if (old && old.join(' ') !== got.join(' ')) return null;
      return walk(i + n, k + 1, { ...vars, [sym]: got });
    }
    if (sym.length > 1 && sym[0] === '*') {
      const old = vars[sym];
      if (old) return row.slice(i, i + old.length).join(' ') === old.join(' ') ? walk(i + old.length, k + 1, vars) : null;
      for (let n = row.length - i; n >= 0; n--) {
        const r = walk(i + n, k + 1, { ...vars, [sym]: row.slice(i, i + n) });
        if (r) return r;
      }
      return null;
    }
    return row[i] === sym ? walk(i + 1, k + 1, vars) : null;
  };
  const r = walk(at, 0, {});
  return r ? { at, len: r.end - at, vars: r.vars } : null;
}

function matches(row: string[], pat: string[]): Match[] {
  const out: Match[] = [];
  const last = pat[0] === '^' ? 0 : row.length;
  for (let at = 0; at <= last; at++) {
    const m = matchAt(row, pat, at);
    if (m) out.push(m);
  }
  return out;
}

export interface RewriteMove {
  rule: number;
  back?: boolean;
  at: number;
  len: number;
  result: string[];
}

const sidesOf = (p: RewriteParams) => p.rules.flatMap((r, rule) => [{ rule, from: words(r.from), to: words(r.to) }, ...(r.both ? [{ rule, back: true, from: words(r.to), to: words(r.from) }] : [])]);

/** Everything that can be done with a row right now. */
export function rewriteMoves(row: string[], p: RewriteParams): RewriteMove[] {
  const out: RewriteMove[] = [];
  for (const side of sidesOf(p)) {
    const seen = new Set<string>();
    for (const m of matches(row, side.from)) {
      const put = side.to.filter((x) => x !== '^' && x !== '$').flatMap((x) => (x.length > 1 && (x[0] === '?' || x[0] === '*') ? (m.vars[x] ?? []) : [x]));
      const result = [...row.slice(0, m.at), ...put, ...row.slice(m.at + m.len)];
      const key = result.join(' ');
      if (!result.length || result.length > p.maxLength || key === row.join(' ') || seen.has(key)) continue;
      seen.add(key);
      out.push({ rule: side.rule, ...(side.back ? { back: true } : {}), at: m.at, len: m.len, result });
    }
  }
  return out;
}

const start = (p: RewriteParams): RewriteState => ({ row: words(p.start), history: [] });
const reached = (s: RewriteState, p: RewriteParams) => s.row.join(' ') === words(p.target).join(' ');

export function rewriteSolve(p: RewriteParams): RewriteState | null {
  const r = shortest<RewriteState, RewriteAction>(start(p), {
    actions: (s) => (p.maxMoves !== undefined && s.history.length >= p.maxMoves ? [] : rewriteMoves(s.row, p).map((m) => ({ type: 'apply', rule: m.rule, at: m.at, ...(m.back ? { back: true } : {}) }))),
    apply: (s, a) => rewriteWidget.applyAction(s, a, p),
    goal: (s) => reached(s, p),
    key: (s) => s.row.join(' '),
    maxNodes: 30000,
  });
  return r?.state ?? null;
}

export const rewriteShow = (p: RewriteParams, sym: string): string => p.show?.[sym] ?? sym;

export const rewriteWidget: WidgetDefinition<RewriteParams, RewriteState, RewriteAction> = {
  kind: 'rewrite',
  title: { de: 'Umformen nach Regeln', en: 'Rewriting by rules' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.type === 'undo') return s.history.length ? { row: s.history[s.history.length - 1].before, history: s.history.slice(0, -1) } : s;
    if (p.maxMoves !== undefined && s.history.length >= p.maxMoves) return s;
    const m = rewriteMoves(s.row, p).find((x) => x.rule === a.rule && x.at === a.at && !!x.back === !!a.back);
    return m ? { row: m.result, history: [...s.history, { rule: m.rule, ...(m.back ? { back: true } : {}), at: m.at, len: m.len, before: s.row }] } : s;
  },
  actions: (s, p) => (p.maxMoves !== undefined && s.history.length >= p.maxMoves ? [] : rewriteMoves(s.row, p).map((m) => ({ type: 'apply' as const, rule: m.rule, at: m.at, ...(m.back ? { back: true } : {}) }))),
  outcome: (s, p) => (reached(s, p) ? 'won' : null),
  isAnswered: (s) => s.history.length > 0,
  isSolved: (s, p) => reached(s, p),
  diagnose(s, _a, p, locale) {
    if (p.maxMoves !== undefined && s.history.length >= p.maxMoves) return t(locale, `Nach ${p.maxMoves} Schritten steht dort noch nicht das Ziel. Nimm Schritte zurück und probier eine andere Reihenfolge.`, `After ${p.maxMoves} steps the target is not there yet. Take steps back and try another order.`);
    return t(locale, 'Das ist noch nicht das Ziel. Vergleiche Zeichen für Zeichen: Was ist zu viel, was fehlt?', 'That is not the target yet. Compare symbol by symbol: what is too much, what is missing?');
  },
  solve: (p) => rewriteSolve(p),
  scope: (s) => ({ row: s.row.join(' '), moves: s.history.length, length: s.row.length }),
  describe(s, p, locale) {
    const line = (row: string[]) => row.map((x) => rewriteShow(p, x)).join(' ');
    const rules = p.rules.map((r, i) => `${r.name ?? i + 1}: ${line(words(r.from))} ${r.both ? '↔' : '→'} ${line(words(r.to)) || '∅'}`).join('; ');
    return t(locale, `Umformen. Zeile: ${line(s.row)}. Ziel: ${line(words(p.target))}. Regeln – ${rules}. Schritte: ${s.history.length}.`, `Rewriting. Row: ${line(s.row)}. Target: ${line(words(p.target))}. Rules – ${rules}. Steps: ${s.history.length}.`);
  },
  validateState: (s, p) => (s.row.length > 0 && s.row.length <= Math.max(p.maxLength, words(p.start).length) ? [] : ['row length']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (words(p.start).length > p.maxLength || words(p.target).length > p.maxLength) issues.push({ level: 'error', code: 'rewrite.length', message: t(locale, 'Start oder Ziel ist länger als maxLength.', 'Start or target is longer than maxLength.') });
    for (const r of p.rules) {
      const bound = new Set(words(r.from).filter((x) => x.length > 1 && (x[0] === '?' || x[0] === '*')));
      for (const x of words(r.to)) if (x.length > 1 && (x[0] === '?' || x[0] === '*') && !bound.has(x)) issues.push({ level: 'error', code: 'rewrite.unbound', message: `Regel »${r.from} → ${r.to}«: ${x} kommt links nicht vor.` });
    }
    return issues;
  },
};
