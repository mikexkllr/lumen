/**
 * "Zwischenspiel" – a mini-game of about a minute between two lessons. Authors
 * write nothing: the rounds are dealt from what the learner has just learned in
 * this course (true-or-false cards, sorting tasks, pairs, key terms), so every
 * course has one after every lesson. Play here is retrieval practice.
 *
 *  - blitz: quick cards from several lessons, mixed
 *  - sort:  the cards of one sorting task, one after the other
 *  - pairs: find what belongs together
 */
import { keyTerms, RECALL_GAP, recallCheck, recallPool } from './recall.ts';
import { hashString, mulberry32, shuffle } from './rng.ts';
import type { Concept, ProblemStep, Step } from './schema.ts';
import { talkProblem } from './talk.ts';
import { bucketIds, bucketTargets, itemIds, type BucketsParams } from './widgets/buckets.ts';
import type { ChoiceParams } from './widgets/choice.ts';
import { clozeParts, type ClozeParams } from './widgets/cloze.ts';
import type { MatchParams } from './widgets/match.ts';
import type { MemoryParams } from './widgets/memory.ts';
import type { StreamParams } from './widgets/stream.ts';
import type { SwipeParams } from './widgets/swipe.ts';

export type InterludeGame = 'blitz' | 'sort' | 'pairs';
export const INTERLUDE_GAMES: readonly InterludeGame[] = ['blitz', 'sort', 'pairs'];

/** One quick question: tap the right option. */
export interface QuickCard {
  key: string;
  /** What is asked (Markdown). */
  question: string;
  /** The card itself; empty when the question says it all. */
  text: string;
  /** In display order; empty for true-or-false cards, whose two buttons (false, true) the app labels. */
  options: string[];
  answer: number;
  why?: string;
}

export interface InterludePair {
  a: string;
  b: string;
}

export interface Interlude {
  game: InterludeGame;
  /** What the whole round is about (sort and pairs). */
  title?: string;
  cards: QuickCard[];
  pairs: InterludePair[];
}

export const INTERLUDE_CARDS = 8;
const MIN_CARDS = 4;
const MIN_PAIRS = 3;
const MAX_PAIRS = 6;
/** Longer texts cannot be read at the pace of a quick round. */
const MAX_QUESTION = 170;
/** A sentence with a gap has to fit on a card on a small phone. */
const MAX_SENTENCE = 125;
const MAX_CARD = 90;
const MAX_OPTION = 60;

type Lesson = Pick<Concept, 'id' | 'steps'>;

const short = (max: number) => (s: string) => s.length <= max;
const TEMPLATE = /\{\{/;

/** The task of a step, if it can be asked out of context: no drawn numbers, no picture, no extra text. */
function plainTask(step: Step): ProblemStep | null {
  const p = step.kind === 'talk' ? talkProblem(step) : step.kind === 'problem' ? step : null;
  if (!p || p.variants || p.visual || p.body || TEMPLATE.test(p.prompt) || p.prompt.length > MAX_QUESTION) return null;
  return p;
}

/** The sentence around the gap – a whole screen is too much for a quick card. */
function gapSentence(text: string, gap: string): string | null {
  const s = text.split(/(?<=[.!?])\s+|\n+/).find((x) => x.includes(gap))?.trim();
  return s && s.length <= MAX_SENTENCE && s.split(/\s+/).length >= 5 ? s : null;
}

/** One card per gap of a cloze text: the other gaps are filled in, the other words are on offer. */
function clozeCards(key: string, params: ClozeParams, seed: number): QuickCard[] {
  const { segments, answers } = clozeParts(params);
  return answers.flatMap((answer, gap): QuickCard[] => {
    const text = gapSentence(segments.map((s, i) => s + (i === gap ? `**${RECALL_GAP}**` : (answers[i] ?? ''))).join(''), RECALL_GAP);
    const rnd = mulberry32(hashString(`${key}#${gap}#${seed}`));
    const others = shuffle([...new Set(params.distractors ?? [])].filter((w) => !answers.includes(w)), rnd).slice(0, 2);
    if (!others.length || !text || TEMPLATE.test(text)) return [];
    const options = shuffle([answer, ...others], rnd);
    return [{ key: `${key}#${gap}`, question: '', text, options, answer: options.indexOf(answer) }];
  }).slice(0, 2);
}

/** Cards that stand on their own, from any lesson of the course. */
function quickCards(lesson: Lesson, pool: readonly string[], seed: number): QuickCard[] {
  const out: QuickCard[] = [];
  for (const step of lesson.steps) {
    if (step.kind === 'explain') {
      const check = keyTerms(step.body).length ? recallCheck({ ...step, visual: undefined }, pool, seed) : null;
      const text = check && gapSentence(check.text, RECALL_GAP);
      if (check && text) out.push({ key: `${lesson.id}/${step.id}`, question: '', text, options: check.options, answer: check.options.indexOf(check.answer) });
      continue;
    }
    const p = plainTask(step);
    if (p?.widget === 'cloze') out.push(...clozeCards(`${lesson.id}/${step.id}`, p.params as ClozeParams, seed));
    if (p?.widget !== 'swipe') continue;
    const params = p.params as SwipeParams;
    params.cards.forEach((c, i) => {
      if (c.text.length > MAX_CARD) return;
      out.push({ key: `${lesson.id}/${step.id}#${i}`, question: p.prompt, text: c.text, options: params.left && params.right ? [params.left, params.right] : [], answer: c.right ? 1 : 0, ...(c.why ? { why: c.why } : {}) });
    });
  }
  return out;
}

/** Multiple choice often leans on the lesson around it: earlier lessons lend their questions only while there is little else to ask. */
function choiceCards(lesson: Lesson, rnd: () => number): QuickCard[] {
  return lesson.steps.flatMap((step): QuickCard[] => {
    const p = step.kind === 'problem' ? plainTask(step) : null;
    if (p?.widget !== 'choice') return [];
    const params = p.params as ChoiceParams;
    const right = params.options.filter((o) => o.correct);
    if (params.multiple || right.length !== 1 || params.options.length > 4 || !params.options.every((o) => o.label.length <= MAX_OPTION)) return [];
    const options = shuffle(params.options.map((o) => o.label), rnd);
    return [{ key: `${lesson.id}/${step.id}`, question: p.prompt, text: '', options, answer: options.indexOf(right[0].label), ...(p.explanation && !TEMPLATE.test(p.explanation) ? { why: p.explanation } : {}) }];
  });
}

/** The cards of one sorting task. */
function sortDeck(lesson: Lesson, step: Step): Interlude | null {
  const p = plainTask(step);
  if (!p) return null;
  let options: string[];
  let items: { text: string; answer: number; why?: string }[];
  if (p.widget === 'buckets') {
    const params = p.params as BucketsParams;
    const ids = bucketIds(params);
    const target = bucketTargets(params);
    options = params.buckets.map((b) => b.label);
    items = itemIds(params).map((id, i) => ({ text: params.items[i].label, answer: ids.indexOf(target[id] ?? '') }));
  } else if (p.widget === 'stream') {
    const params = p.params as StreamParams;
    options = params.lanes;
    items = params.cards.map((c) => ({ text: c.text, answer: c.lane, ...(c.why ? { why: c.why } : {}) }));
  } else return null;
  items = items.filter((x) => x.answer >= 0 && x.text.length <= MAX_CARD);
  if (items.length < MIN_CARDS || !options.every(short(MAX_OPTION))) return null;
  return { game: 'sort', title: p.prompt, pairs: [], cards: items.map((x, i) => ({ key: `${lesson.id}/${step.id}#${i}`, question: '', options, ...x })) };
}

/** The pairs of one matching or memory task. */
function pairDeck(step: Step): Interlude | null {
  const p = plainTask(step);
  if (!p) return null;
  const pairs: InterludePair[] =
    p.widget === 'match' ? (p.params as MatchParams).pairs.map((x) => ({ a: x.left, b: x.right }))
    : p.widget === 'memory' ? (p.params as MemoryParams).pairs.map((x) => ({ a: x.a, b: x.b }))
    : [];
  const distinct = new Set(pairs.flatMap((x) => [x.a, x.b])).size === pairs.length * 2;
  if (pairs.length < MIN_PAIRS || !distinct || !pairs.every((x) => short(MAX_OPTION)(x.a) && short(MAX_OPTION)(x.b))) return null;
  return { game: 'pairs', title: p.prompt, cards: [], pairs };
}

const pickOne = <T>(list: readonly T[], rnd: () => number): T => list[Math.floor(rnd() * list.length)];

/**
 * Deals the mini-game after a lesson. `lessons` are the lessons of the course
 * the learner has finished, in any order; `current` the one just completed.
 * `round` counts up with every game played, so the kinds of game take turns.
 * Null when the course has not taught enough yet.
 */
export function buildInterlude(lessons: readonly Lesson[], current: string, round = 0): Interlude | null {
  const rnd = mulberry32(hashString(`${current}#${round}`));
  const here = lessons.filter((l) => l.id === current);
  const earlier = lessons.filter((l) => l.id !== current);
  const pool = recallPool(lessons.flatMap((l) => l.steps.filter((s) => s.kind !== 'talk')) as { body?: string }[]);
  const decks = new Map<InterludeGame, Interlude>();

  const fresh = shuffle(here.flatMap((l) => [...quickCards(l, pool, round), ...choiceCards(l, rnd)]), rnd);
  let known = shuffle(earlier.flatMap((l) => quickCards(l, pool, round)), rnd);
  if (fresh.length + known.length < INTERLUDE_CARDS) known = [...known, ...shuffle(earlier.flatMap((l) => choiceCards(l, rnd)), rnd)];
  // half from the lesson just finished, half from earlier ones; either side fills up for the other
  const half = Math.min(fresh.length, Math.max(INTERLUDE_CARDS / 2, INTERLUDE_CARDS - known.length));
  const cards = [...fresh.slice(0, half), ...known.slice(0, INTERLUDE_CARDS - half)];
  if (cards.length >= MIN_CARDS) decks.set('blitz', { game: 'blitz', cards: shuffle(cards, rnd), pairs: [] });

  const every = [...here, ...earlier];
  const sorts = every.flatMap((l) => l.steps.map((s) => sortDeck(l, s)).filter((d) => d !== null));
  if (sorts.length) {
    const deck = pickOne(sorts, rnd);
    decks.set('sort', { ...deck, cards: shuffle(deck.cards, rnd).slice(0, INTERLUDE_CARDS) });
  }
  const pairs = every.flatMap((l) => l.steps.map(pairDeck).filter((d) => d !== null));
  if (pairs.length) {
    const deck = pickOne(pairs, rnd);
    decks.set('pairs', { ...deck, pairs: shuffle(deck.pairs, rnd).slice(0, MAX_PAIRS) });
  }

  const games = INTERLUDE_GAMES.filter((g) => decks.has(g));
  if (!games.length) return null;
  return decks.get(games[(lessons.length + round) % games.length])!;
}

/** Points for a right answer: they grow with the run of right answers; being quick is a bonus, never a must. */
export const COMBO_MAX = 5;
export function interludePoints(run: number, quick: boolean): number {
  return 10 * Math.min(COMBO_MAX, Math.max(1, run)) + (quick ? 5 : 0);
}
