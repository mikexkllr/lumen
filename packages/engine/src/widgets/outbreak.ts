import { z } from 'zod';
import { shortest } from './search.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Ausbruch" (the firefighter problem): something spreads through a network. Every turn
 * the learner protects a few places, then it jumps to every unprotected neighbour. The
 * same game tells of vaccination, firewalls, forest fires, rumours and cascading failures.
 */
const Params = z.object({
  nodes: z.array(z.object({ id: z.string(), x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).strict()).min(4).max(24),
  edges: z.array(z.tuple([z.string(), z.string()])).min(3),
  /** Where it starts. */
  source: z.array(z.string()).min(1).max(3),
  /** Places that can be protected per turn. */
  perTurn: z.number().int().min(1).max(3).default(1),
  /** Protection before the first spread (a vaccination before the outbreak). */
  before: z.number().int().min(0).max(6).default(0),
  /** At least this many places must stay healthy. */
  save: z.number().int().min(1),
  theme: z.enum(['virus', 'fire', 'malware', 'rumour', 'blackout']).default('virus'),
});

export type OutbreakParams = z.infer<typeof Params>;
export interface OutbreakState {
  hit: string[];
  safe: string[];
  /** Protections left in this turn. */
  left: number;
  turn: number;
  over: boolean;
  /** Places reached in the latest step, for the animation. */
  fresh: string[];
}
export type OutbreakAction = { type: 'protect'; id: string } | { type: 'reset' };

export const outbreakNeighbours = (p: OutbreakParams, id: string) => p.edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

const reachable = (p: OutbreakParams, s: Pick<OutbreakState, 'hit' | 'safe'>) => [...new Set(s.hit.flatMap((h) => outbreakNeighbours(p, h)))].filter((n) => !s.hit.includes(n) && !s.safe.includes(n));

function start(p: OutbreakParams): OutbreakState {
  return { hit: [...p.source], safe: [], left: p.before || p.perTurn, turn: 0, over: false, fresh: [...p.source] };
}

function spread(p: OutbreakParams, s: OutbreakState): OutbreakState {
  const fresh = reachable(p, s);
  const hit = [...s.hit, ...fresh];
  const next: OutbreakState = { ...s, hit, fresh, left: p.perTurn, turn: s.turn + 1 };
  return { ...next, over: !reachable(p, next).length };
}

export const outbreakSaved = (s: OutbreakState, p: OutbreakParams) => p.nodes.length - s.hit.length;

export function outbreakSolve(p: OutbreakParams): OutbreakState | null {
  const r = shortest<OutbreakState, OutbreakAction>(start(p), {
    // protecting far from the front can wait: near places first keeps the search small
    actions: (s) => outbreakWidget.actions!(s, p),
    apply: (s, a) => outbreakWidget.applyAction(s, a, p),
    goal: (s) => outbreakWidget.isSolved!(s, p),
    key: (s) => `${[...s.hit].sort()}|${[...s.safe].sort()}|${s.left}`,
    maxNodes: 150000,
  });
  return r?.state ?? null;
}

const WORDS = {
  virus: { de: ['Virus', 'angesteckt', 'geimpft'], en: ['virus', 'infected', 'vaccinated'] },
  fire: { de: ['Feuer', 'verbrannt', 'geschützt'], en: ['fire', 'burnt', 'protected'] },
  malware: { de: ['Schadprogramm', 'befallen', 'abgesichert'], en: ['malware', 'infected', 'secured'] },
  rumour: { de: ['Gerücht', 'gehört', 'aufgeklärt'], en: ['rumour', 'heard it', 'informed'] },
  blackout: { de: ['Stromausfall', 'dunkel', 'abgesichert'], en: ['blackout', 'dark', 'secured'] },
} as const;
export const outbreakWords = (p: OutbreakParams, locale: string) => WORDS[p.theme][locale.startsWith('de') ? 'de' : 'en'];

export const outbreakWidget: WidgetDefinition<OutbreakParams, OutbreakState, OutbreakAction> = {
  kind: 'outbreak',
  title: { de: 'Ausbruch stoppen', en: 'Stop the outbreak' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (s.over || s.left < 1 || s.hit.includes(a.id) || s.safe.includes(a.id) || !p.nodes.some((n) => n.id === a.id)) return s;
    const next: OutbreakState = { ...s, safe: [...s.safe, a.id], left: s.left - 1, fresh: [] };
    if (!reachable(p, next).length) return { ...next, over: true };
    return next.left > 0 ? next : spread(p, next);
  },
  actions: (s, p) => (s.over ? [] : p.nodes.filter((n) => !s.hit.includes(n.id) && !s.safe.includes(n.id)).map((n) => ({ type: 'protect' as const, id: n.id }))),
  outcome: (s, p) => (!s.over ? null : outbreakSaved(s, p) >= p.save ? 'won' : 'lost'),
  isAnswered: (s) => s.over,
  isSolved: (s, p) => s.over && outbreakSaved(s, p) >= p.save,
  diagnose: (s, _a, p, locale) => t(locale, `${outbreakSaved(s, p)} von ${p.nodes.length} sind verschont, nötig sind ${p.save}. Schütze Engstellen: Punkte, durch die viele Wege führen.`, `${outbreakSaved(s, p)} of ${p.nodes.length} were spared, ${p.save} are needed. Protect bottlenecks: points many paths run through.`),
  solve: (p) => outbreakSolve(p),
  scope: (s, p) => ({ saved: outbreakSaved(s, p), protected: s.safe.length, turn: s.turn }),
  describe(s, p, locale) {
    const [name, hit, safe] = outbreakWords(p, locale);
    return t(locale, `Netz mit ${p.nodes.length} Punkten, ein ${name} breitet sich aus. ${hit}: ${s.hit.join(', ')}. ${safe}: ${s.safe.join(', ') || 'keiner'}. Ziel: mindestens ${p.save} verschont. ${s.over ? 'Es ist gestoppt.' : `Noch ${s.left} in dieser Runde zu schützen.`}`, `Network of ${p.nodes.length} points, ${name} is spreading. ${hit}: ${s.hit.join(', ')}. ${safe}: ${s.safe.join(', ') || 'none'}. Goal: at least ${p.save} spared. ${s.over ? 'It has stopped.' : `${s.left} more to protect this turn.`}`);
  },
  validateState: (s) => (s.safe.some((x) => s.hit.includes(x)) ? ['protected and hit'] : []),
  lint(p, _a, locale) {
    const ids = new Set(p.nodes.map((n) => n.id));
    const issues: LintIssue[] = [];
    if (ids.size !== p.nodes.length || p.edges.some(([a, b]) => !ids.has(a) || !ids.has(b) || a === b) || p.source.some((x) => !ids.has(x))) issues.push({ level: 'error', code: 'outbreak.graph', message: t(locale, 'Kanten oder Quelle nennen unbekannte Punkte.', 'Edges or source name unknown points.') });
    for (let i = 0; i < p.nodes.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(p.nodes[i].x - p.nodes[j].x, p.nodes[i].y - p.nodes[j].y) < 11) {
      issues.push({ level: 'warning', code: 'visual.dense', message: t(locale, `Punkte ${p.nodes[i].id} und ${p.nodes[j].id} liegen zu dicht.`, `Points ${p.nodes[i].id} and ${p.nodes[j].id} are too close.`) });
    }
    return issues;
  },
};
