import { z } from 'zod';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Code knacken" (the bulls-and-cows family): find the secret row. After every try the
 * machine says how many symbols are right and in place, and how many are right but in
 * another place. With `clues` it becomes a pure deduction puzzle: earlier tries are given
 * and only one code fits them all.
 */
const Params = z.object({
  /** The symbols to choose from; letters such as A, C, G, T or shapes when left out. */
  symbols: z.array(z.string().min(1).max(3)).min(3).max(8).optional(),
  colors: z.number().int().min(3).max(8).default(5),
  secret: z.array(z.number().int().min(0)).min(2).max(5),
  tries: z.number().int().min(1).max(10).default(6),
  /** Earlier tries, answered by the machine itself. */
  clues: z.array(z.array(z.number().int().min(0)).min(2).max(5)).max(6).default([]),
  /** No symbol appears twice (said to the learner). */
  distinct: z.boolean().default(false),
});

export type CodeParams = z.infer<typeof Params>;
export interface CodeState {
  current: (number | null)[];
  guesses: number[][];
}
export type CodeAction = { type: 'set'; slot: number; value: number | null } | { type: 'submit' } | { type: 'reset' };

export const codeColors = (p: CodeParams) => p.symbols?.length ?? p.colors;

/** exact = right symbol in the right place, near = right symbol in another place. */
export function codeAnswer(secret: readonly number[], guess: readonly number[]): { exact: number; near: number } {
  let exact = 0;
  const a = new Map<number, number>();
  const b = new Map<number, number>();
  secret.forEach((v, i) => {
    if (v === guess[i]) exact++;
    else {
      a.set(v, (a.get(v) ?? 0) + 1);
      b.set(guess[i], (b.get(guess[i]) ?? 0) + 1);
    }
  });
  let near = 0;
  for (const [v, n] of a) near += Math.min(n, b.get(v) ?? 0);
  return { exact, near };
}

/** Every code that still fits all answers so far. */
export function codeCandidates(p: CodeParams, tries: readonly (readonly number[])[]): number[][] {
  const n = p.secret.length;
  const k = codeColors(p);
  const out: number[][] = [];
  const walk = (c: number[]) => {
    if (c.length === n) {
      if (tries.every((g) => {
        const want = codeAnswer(p.secret, g);
        const got = codeAnswer(c, g);
        return want.exact === got.exact && want.near === got.near;
      })) out.push(c);
      return;
    }
    for (let v = 0; v < k; v++) if (!p.distinct || !c.includes(v)) walk([...c, v]);
  };
  walk([]);
  return out;
}

const start = (p: CodeParams): CodeState => ({ current: p.secret.map(() => null), guesses: [] });
const hit = (s: CodeState, p: CodeParams) => s.guesses.some((g) => g.every((v, i) => v === p.secret[i]));

export const codebreakWidget: WidgetDefinition<CodeParams, CodeState, CodeAction> = {
  kind: 'codebreak',
  title: { de: 'Code knacken', en: 'Break the code' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (hit(s, p) || s.guesses.length >= p.tries) return s;
    if (a.type === 'set') {
      if (a.slot < 0 || a.slot >= p.secret.length || (a.value !== null && (a.value < 0 || a.value >= codeColors(p)))) return s;
      return { ...s, current: s.current.map((v, i) => (i === a.slot ? a.value : v)) };
    }
    if (s.current.some((v) => v === null)) return s;
    return { current: s.current.map(() => null), guesses: [...s.guesses, s.current as number[]] };
  },
  actions(s, p) {
    if (hit(s, p) || s.guesses.length >= p.tries) return [];
    const out: CodeAction[] = [];
    const slot = s.current.findIndex((v) => v === null);
    if (slot >= 0) for (let v = 0; v < codeColors(p); v++) out.push({ type: 'set', slot, value: v });
    else out.push({ type: 'submit' });
    return out;
  },
  outcome: (s, p) => (hit(s, p) ? 'won' : s.guesses.length >= p.tries ? 'lost' : null),
  isAnswered: (s, p) => hit(s, p) || s.guesses.length >= p.tries,
  isSolved: (s, p) => hit(s, p),
  diagnose: (s, _a, p, locale) => {
    const left = codeCandidates(p, [...p.clues, ...s.guesses.slice(0, -1)]).length;
    return t(locale, `Nicht geknackt. Vor deinem letzten Versuch passten noch ${left} Codes zu allen Antworten. Nimm nur Codes, die jede frühere Antwort erklären.`, `Not cracked. Before your last try, ${left} codes still fitted every answer. Only try codes that explain every earlier answer.`);
  },
  solve: (p) => ({ current: p.secret.map(() => null), guesses: [[...p.secret]] }),
  countSolutions: (p) => (p.clues.length ? codeCandidates(p, p.clues).length : 1),
  requiresUnique: (p) => p.clues.length > 0 && p.tries === 1,
  scope: (s, p) => ({ tries: s.guesses.length, left: codeCandidates(p, [...p.clues, ...s.guesses]).length }),
  describe(s, p, locale) {
    const name = (v: number) => p.symbols?.[v] ?? t(locale, `Symbol ${v + 1}`, `symbol ${v + 1}`);
    const line = (g: readonly number[]) => {
      const r = codeAnswer(p.secret, g);
      return `${g.map(name).join(' ')} (${t(locale, `${r.exact} am richtigen Platz, ${r.near} am falschen`, `${r.exact} in place, ${r.near} misplaced`)})`;
    };
    const all = [...p.clues, ...s.guesses].map(line).join('; ');
    return t(locale, `Geheimcode aus ${p.secret.length} Plätzen, ${codeColors(p)} Symbole. ${all ? `Bisher: ${all}. ` : ''}Noch ${p.tries - s.guesses.length} Versuche.`, `Secret code of ${p.secret.length} places, ${codeColors(p)} symbols. ${all ? `So far: ${all}. ` : ''}${p.tries - s.guesses.length} tries left.`);
  },
  validateState: (s, p) => (s.guesses.length <= p.tries && s.current.length === p.secret.length ? [] : ['code state']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    const k = codeColors(p);
    if ([p.secret, ...p.clues].some((g) => g.length !== p.secret.length || g.some((v) => v >= k))) issues.push({ level: 'error', code: 'code.range', message: t(locale, 'Code oder Hinweis passt nicht zu Länge und Symbolen.', 'Code or clue does not fit the length and symbols.') });
    else if (k ** p.secret.length > 5000) issues.push({ level: 'warning', code: 'visual.dense', message: t(locale, 'Sehr viele mögliche Codes.', 'Very many possible codes.') });
    if (p.distinct && new Set(p.secret).size !== p.secret.length) issues.push({ level: 'error', code: 'code.distinct', message: t(locale, 'distinct, aber der Code wiederholt ein Symbol.', 'distinct, but the code repeats a symbol.') });
    return issues;
  },
};
