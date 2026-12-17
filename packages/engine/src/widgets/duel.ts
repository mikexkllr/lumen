import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type WidgetDefinition } from './types.ts';

/**
 * "Duell": the same decision round after round against an opponent with a fixed character –
 * cooperate or defect, share or fight. What pays in one round can ruin ten.
 */
const PLAYERS = ['tit-for-tat', 'always-cooperate', 'always-defect', 'grudger', 'pavlov', 'tit-for-two-tats', 'alternate'] as const;
const Params = z.object({
  opponent: z.enum(PLAYERS),
  rounds: z.number().int().min(3).max(10).default(6),
  /** Points for me and the other: both cooperate, I am cheated, I cheat, both defect. */
  payoff: z.object({ cc: z.tuple([z.number(), z.number()]), cd: z.tuple([z.number(), z.number()]), dc: z.tuple([z.number(), z.number()]), dd: z.tuple([z.number(), z.number()]) }).strict().default({ cc: [3, 3], cd: [0, 5], dc: [5, 0], dd: [1, 1] }),
  goal: z.number(),
  moves: z.tuple([z.string().max(18), z.string().max(18)]).optional(),
  name: z.string().max(24).optional(),
});

export type DuelParams = z.infer<typeof Params>;
export type DuelMove = 'c' | 'd';
export interface DuelState {
  mine: DuelMove[];
  theirs: DuelMove[];
}
export type DuelAction = { type: 'play'; move: DuelMove } | { type: 'reset' };

/** What the opponent does next, knowing only the past. */
export function duelReply(who: DuelParams['opponent'], s: DuelState): DuelMove {
  const i = s.mine.length;
  const last = s.mine[i - 1];
  switch (who) {
    case 'always-cooperate': return 'c';
    case 'always-defect': return 'd';
    case 'alternate': return i % 2 ? 'd' : 'c';
    case 'grudger': return s.mine.includes('d') ? 'd' : 'c';
    case 'tit-for-two-tats': return last === 'd' && s.mine[i - 2] === 'd' ? 'd' : 'c';
    case 'pavlov': return !i ? 'c' : s.mine[i - 1] === s.theirs[i - 1] ? 'c' : 'd';
    default: return last ?? 'c';
  }
}

export function duelScore(p: DuelParams, s: DuelState): [number, number] {
  return s.mine.reduce<[number, number]>(([a, b], m, i) => {
    const [x, y] = p.payoff[`${m}${s.theirs[i]}` as 'cc'];
    return [a + x, b + y];
  }, [0, 0]);
}

const over = (s: DuelState, p: DuelParams) => s.mine.length >= p.rounds;

export const duelWidget: WidgetDefinition<DuelParams, DuelState, DuelAction> = {
  kind: 'duel',
  title: { de: 'Duell', en: 'Duel' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: () => ({ mine: [], theirs: [] }),
  applyAction(s, a, p) {
    if (a.type === 'reset') return { mine: [], theirs: [] };
    if (over(s, p) || (a.move !== 'c' && a.move !== 'd')) return s;
    return { mine: [...s.mine, a.move], theirs: [...s.theirs, duelReply(p.opponent, s)] };
  },
  actions: (s, p) => (over(s, p) ? [] : [{ type: 'play', move: 'c' }, { type: 'play', move: 'd' }]),
  outcome: (s, p) => (!over(s, p) ? null : duelScore(p, s)[0] >= p.goal ? 'won' : 'lost'),
  isAnswered: (s, p) => over(s, p),
  isSolved: (s, p) => over(s, p) && duelScore(p, s)[0] >= p.goal,
  diagnose: (s, _a, p, locale) => t(locale, `${duelScore(p, s)[0]} Punkte, gebraucht werden ${p.goal}. Schau, wie der andere auf deinen letzten Zug antwortet – daraus folgt, was sich lohnt.`, `${duelScore(p, s)[0]} points, ${p.goal} are needed. Watch how the other side answers your last move – that tells you what pays.`),
  solve: (p) => shortest<DuelState, DuelAction>({ mine: [], theirs: [] }, { actions: (s) => duelWidget.actions!(s, p), apply: (s, a) => duelWidget.applyAction(s, a, p), goal: (s) => duelWidget.isSolved!(s, p), key: (s) => `${s.mine.join('')}|${s.theirs.join('')}` })?.state ?? null,
  scope: (s, p) => ({ points: duelScore(p, s)[0], other: duelScore(p, s)[1], round: s.mine.length }),
  describe(s, p, locale) {
    const n = p.moves ?? (t(locale, 'zusammenarbeiten|betrügen', 'cooperate|defect').split('|') as [string, string]);
    const [a, b] = duelScore(p, s);
    const log = s.mine.map((m, i) => `${i + 1}: ${n[m === 'c' ? 0 : 1]} / ${n[s.theirs[i] === 'c' ? 0 : 1]}`).join(', ');
    return t(locale, `Duell über ${p.rounds} Runden: ${n.join(' oder ')}. Punkte ${a} zu ${b}, Ziel ${p.goal}.${log ? ` Verlauf (ich / der andere) – ${log}.` : ''}`, `Duel over ${p.rounds} rounds: ${n.join(' or ')}. Points ${a} to ${b}, goal ${p.goal}.${log ? ` So far (me / the other) – ${log}.` : ''}`);
  },
  validateState: (s, p) => (s.mine.length === s.theirs.length && s.mine.length <= p.rounds ? [] : ['rounds']),
  lint: () => [],
};
