import { z } from 'zod';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Moleküle bauen": atoms lie on the table, the learner ties them with single, double and
 * triple bonds until every atom has as many as it can form and all hang together. Played
 * with plain numbers instead of elements it is the bridge puzzle Hashi.
 */
const Params = z.object({
  atoms: z.array(z.object({ el: z.string().min(1).max(3), x: z.number(), y: z.number(), bonds: z.number().int().min(1).max(8).optional() }).strict()).min(2).max(16),
  /** Pairs that can be tied (atom indices). Left out: neighbours at distance 1. */
  links: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).optional(),
  maxOrder: z.number().int().min(1).max(3).default(3),
  name: z.string().max(40).optional(),
  /** Numbers on islands instead of atoms. */
  style: z.enum(['atoms', 'islands']).default('atoms'),
});

export type BondsParams = z.infer<typeof Params>;
export interface BondsState {
  /** Bond order per link. */
  order: number[];
}
export type BondsAction = { type: 'set'; link: number; order: number } | { type: 'reset' };

const VALENCE: Record<string, number> = { H: 1, F: 1, Cl: 1, Br: 1, I: 1, O: 2, S: 2, N: 3, P: 3, B: 3, C: 4, Si: 4 };
export const bondsWanted = (p: BondsParams, i: number): number => p.atoms[i].bonds ?? VALENCE[p.atoms[i].el] ?? (Number(p.atoms[i].el) || 1);

export function bondLinks(p: BondsParams): [number, number][] {
  if (p.links) return p.links;
  const out: [number, number][] = [];
  for (let i = 0; i < p.atoms.length; i++) for (let j = i + 1; j < p.atoms.length; j++) if (Math.hypot(p.atoms[i].x - p.atoms[j].x, p.atoms[i].y - p.atoms[j].y) < 1.2) out.push([i, j]);
  return out;
}

export const bondsAt = (p: BondsParams, s: BondsState, i: number): number => bondLinks(p).reduce((n, [a, b], k) => n + (a === i || b === i ? s.order[k] : 0), 0);

function connected(p: BondsParams, order: readonly number[]): boolean {
  const links = bondLinks(p);
  const seen = new Set([0]);
  const todo = [0];
  while (todo.length) {
    const i = todo.pop()!;
    links.forEach(([a, b], k) => {
      if (!order[k]) return;
      const o = a === i ? b : b === i ? a : -1;
      if (o >= 0 && !seen.has(o)) {
        seen.add(o);
        todo.push(o);
      }
    });
  }
  return seen.size === p.atoms.length;
}

/** All ways to satisfy every atom (up to `limit`) – benzene famously has two. */
export function bondsSolutions(p: BondsParams, limit = 3): number[][] {
  const links = bondLinks(p);
  const left = p.atoms.map((_a, i) => bondsWanted(p, i));
  const rest = p.atoms.map((_a, i) => links.filter(([a, b]) => a === i || b === i).length);
  const order = links.map(() => 0);
  const out: number[][] = [];
  const walk = (k: number) => {
    if (out.length >= limit) return;
    if (k === links.length) {
      if (left.every((n) => n === 0) && connected(p, order)) out.push([...order]);
      return;
    }
    const [a, b] = links[k];
    rest[a]--;
    rest[b]--;
    for (let o = 0; o <= Math.min(p.maxOrder, left[a], left[b]); o++) {
      left[a] -= o;
      left[b] -= o;
      order[k] = o;
      if (left[a] <= rest[a] * p.maxOrder && left[b] <= rest[b] * p.maxOrder) walk(k + 1);
      left[a] += o;
      left[b] += o;
    }
    order[k] = 0;
    rest[a]++;
    rest[b]++;
  };
  walk(0);
  return out;
}

const start = (p: BondsParams): BondsState => ({ order: bondLinks(p).map(() => 0) });
const full = (p: BondsParams, s: BondsState) => p.atoms.every((_a, i) => bondsAt(p, s, i) === bondsWanted(p, i));

export const bondsWidget: WidgetDefinition<BondsParams, BondsState, BondsAction> = {
  kind: 'bonds',
  title: { de: 'Moleküle bauen', en: 'Build molecules' },
  params: Params,
  interactive: true,
  autoHints: true,
  init: (p) => start(p),
  applyAction(s, a, p) {
    if (a.type === 'reset') return start(p);
    if (a.link < 0 || a.link >= s.order.length) return s;
    return { order: s.order.map((o, k) => (k === a.link ? Math.min(p.maxOrder, Math.max(0, Math.round(a.order))) : o)) };
  },
  actions: (s, p) => s.order.map((o, link) => ({ type: 'set' as const, link, order: (o + 1) % (p.maxOrder + 1) })),
  outcome: (s, p) => (bondsWidget.isSolved!(s, p) ? 'won' : null),
  isAnswered: (s) => s.order.some((o) => o > 0),
  isSolved: (s, p) => full(p, s) && connected(p, s.order),
  diagnose(s, _a, p, locale) {
    if (full(p, s)) return t(locale, 'Alle sind satt, aber es sind noch getrennte Teile. Alles muss zusammenhängen.', 'All are satisfied, but there are still separate parts. Everything has to hang together.');
    const i = p.atoms.findIndex((_x, k) => bondsAt(p, s, k) !== bondsWanted(p, k));
    const have = bondsAt(p, s, i);
    const want = bondsWanted(p, i);
    return t(locale, `${p.style === 'islands' ? `Die Insel ${p.atoms[i].el}` : `Ein Atom ${p.atoms[i].el}`} hat ${have} ${have === 1 ? 'Verbindung' : 'Verbindungen'}, braucht aber ${want}.`, `${p.style === 'islands' ? `Island ${p.atoms[i].el}` : `One ${p.atoms[i].el} atom`} has ${have} ${have === 1 ? 'bond' : 'bonds'} but needs ${want}.`);
  },
  solve(p) {
    const [order] = bondsSolutions(p, 1);
    return order ? { order } : null;
  },
  countSolutions: (p) => bondsSolutions(p, 3).length,
  scope: (s, p) => ({ order: s.order, missing: p.atoms.reduce((n, _a, i) => n + Math.max(0, bondsWanted(p, i) - bondsAt(p, s, i)), 0) }),
  describe(s, p, locale) {
    const names = p.atoms.map((a, i) => `${a.el}${p.atoms.filter((b) => b.el === a.el).length > 1 ? `(${i + 1})` : ''}`);
    const list = bondLinks(p).map(([a, b], k) => (s.order[k] ? `${names[a]}${['', '–', '=', '≡'][s.order[k]]}${names[b]}` : null)).filter(Boolean).join(', ');
    return t(locale, `${p.name ? `${p.name}: ` : ''}${p.atoms.length} ${p.style === 'islands' ? 'Inseln' : 'Atome'} ${names.join(', ')}. Verbindungen: ${list || 'noch keine'}.`, `${p.name ? `${p.name}: ` : ''}${p.atoms.length} ${p.style === 'islands' ? 'islands' : 'atoms'} ${names.join(', ')}. Bonds: ${list || 'none yet'}.`);
  },
  validateState: (s, p) => (s.order.every((o) => o >= 0 && o <= p.maxOrder) ? [] : ['bond order']),
  lint(p, _a, locale) {
    const issues: LintIssue[] = [];
    if (p.links?.some(([a, b]) => a >= p.atoms.length || b >= p.atoms.length || a === b)) return [{ level: 'error', code: 'bonds.links', message: t(locale, 'links nennt unbekannte Atome.', 'links names unknown atoms.') }];
    if (!bondsSolutions(p, 1).length) issues.push({ level: 'error', code: 'bonds.impossible', message: t(locale, 'So lassen sich nicht alle Atome absättigen.', 'The atoms cannot all be satisfied this way.') });
    return issues;
  },
};
