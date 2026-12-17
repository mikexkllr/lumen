import { z } from 'zod';
import { alternates, t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Fließband": cards come down one by one and have to go into the right lane before they
 * land. Fast recognition, the way an expert sees at a glance what a beginner works out.
 * The clock belongs to the app (it can be switched off); the engine only knows picks and misses.
 */
const Params = z.object({
  lanes: z.array(z.string().min(1).max(20)).min(2).max(3),
  cards: z.array(z.object({ text: z.string().min(1).max(44), lane: z.number().int().min(0).max(2), why: z.string().max(140).optional() }).strict()).min(5).max(16),
  /** Mistakes that are forgiven. */
  misses: z.number().int().min(0).max(5).default(2),
  /** Seconds a card takes to land. */
  seconds: z.number().min(2).max(20).default(6),
});

export type StreamParams = z.infer<typeof Params>;
export interface StreamState {
  /** Lane per card; −1: landed without a decision. */
  picks: number[];
}
export type StreamAction = { type: 'pick'; lane: number } | { type: 'miss' } | { type: 'reset' };

export const streamWrong = (s: StreamState, p: StreamParams) => s.picks.filter((l, i) => l !== p.cards[i].lane).length;
const over = (s: StreamState, p: StreamParams) => s.picks.length >= p.cards.length || streamWrong(s, p) > p.misses;

export const streamWidget: WidgetDefinition<StreamParams, StreamState, StreamAction> = {
  kind: 'stream',
  title: { de: 'Fließband', en: 'Conveyor' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: () => ({ picks: [] }),
  applyAction(s, a, p) {
    if (a.type === 'reset') return { picks: [] };
    if (over(s, p)) return s;
    if (a.type === 'miss') return { picks: [...s.picks, -1] };
    return a.lane >= 0 && a.lane < p.lanes.length ? { picks: [...s.picks, a.lane] } : s;
  },
  actions: (s, p) => (over(s, p) ? [] : [...p.lanes.map((_l, lane) => ({ type: 'pick' as const, lane })), { type: 'miss' as const }]),
  outcome: (s, p) => (!over(s, p) ? null : streamWrong(s, p) <= p.misses ? 'won' : 'lost'),
  isAnswered: (s, p) => over(s, p),
  isSolved: (s, p) => s.picks.length === p.cards.length && streamWrong(s, p) <= p.misses,
  diagnose(s, _a, p, locale) {
    const i = s.picks.map((l, k) => (l !== p.cards[k].lane ? k : -1)).filter((k) => k >= 0).pop();
    if (i === undefined) return null;
    const c = p.cards[i];
    return `${t(locale, `»${c.text}« gehört zu »${p.lanes[c.lane]}«.`, `“${c.text}” belongs to “${p.lanes[c.lane]}”.`)}${c.why ? ` ${c.why}` : ''}`;
  },
  solve: (p) => ({ picks: p.cards.map((c) => c.lane) }),
  scope: (s, p) => ({ wrong: streamWrong(s, p), done: s.picks.length }),
  describe(s, p, locale) {
    const now = p.cards[s.picks.length];
    return t(locale, `Fließband mit den Spuren ${p.lanes.join(', ')}. ${s.picks.length} von ${p.cards.length} Karten sortiert, ${streamWrong(s, p)} Fehler.${now && !over(s, p) ? ` Jetzt: ${now.text}.` : ''}`, `Conveyor with the lanes ${p.lanes.join(', ')}. ${s.picks.length} of ${p.cards.length} cards sorted, ${streamWrong(s, p)} mistakes.${now && !over(s, p) ? ` Now: ${now.text}.` : ''}`);
  },
  validateState: (s, p) => (s.picks.length <= p.cards.length ? [] : ['too many picks']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (p.cards.some((c) => c.lane >= p.lanes.length)) issues.push({ level: 'error', code: 'stream.lane', message: t(locale, 'Eine Karte gehört zu einer Spur, die es nicht gibt.', 'A card belongs to a lane that does not exist.') });
    p.lanes.forEach((l, i) => {
      if (!p.cards.some((c) => c.lane === i)) issues.push({ level: 'error', code: 'stream.empty', message: t(locale, `In die Spur »${l}« gehört keine Karte.`, `No card belongs to the lane “${l}”.`) });
    });
    if (new Set(p.cards.map((c) => c.text)).size !== p.cards.length) issues.push({ level: 'error', code: 'stream.duplicate', message: t(locale, 'Eine Karte kommt doppelt vor.', 'A card appears twice.') });
    if (alternates(p.cards.map((c) => c.lane))) issues.push({ level: 'warning', code: 'cards.alternate', message: t(locale, 'Die Karten wechseln streng die Seite. Misch sie, sonst tippt man sie durch, ohne zu lesen.', 'The cards strictly switch sides. Mix them, or people tap through without reading.') });
    return issues;
  },
};
