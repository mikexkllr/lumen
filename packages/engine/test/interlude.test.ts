import { describe, expect, it } from 'vitest';
import { addDays, buildInterlude, deriveProgress, INTERLUDE_CARDS, interludePoints, interludeRecord, INTERLUDES_WITH_XP, XP, type InterludeEvent, type Step } from '../src/index.ts';

const lesson = (id: string, steps: Record<string, unknown>[]) => ({ id, steps: steps.map((s, i) => ({ id: `${id}/s${i}`, ...s })) as unknown as Step[] });
const swipe = (n: number) => ({ kind: 'problem', widget: 'swipe', prompt: 'Stimmt das?', params: { cards: Array.from({ length: n }, (_, i) => ({ text: `Satz ${i}`, right: i % 2 === 0, why: `Grund ${i}` })) } });
const buckets = { kind: 'problem', widget: 'buckets', prompt: 'Sortiere.', params: { buckets: [{ label: 'gerade' }, { label: 'ungerade' }], items: [1, 2, 3, 4, 5, 6].map((n) => ({ label: `Zahl ${n}`, bucket: n % 2 ? 'ungerade' : 'gerade' })) } };
const match = { kind: 'problem', widget: 'match', prompt: 'Was gehört zusammen?', params: { pairs: [1, 2, 3, 4].map((n) => ({ left: `${n}²`, right: `${n * n}!` })) } };
const choice = (over = {}) => ({ kind: 'problem', widget: 'choice', prompt: 'Welche Zahl ist prim?', params: { options: [{ label: 'neun' }, { label: 'sieben', correct: true }, { label: 'acht' }] }, explanation: 'Sieben hat nur zwei Teiler.', ...over });

describe('the mini-game between two lessons', () => {
  it('needs something to ask', () => {
    expect(buildInterlude([lesson('a', [{ kind: 'explain', body: 'Hallo.' }])], 'a')).toBeNull();
    expect(buildInterlude([], 'a')).toBeNull();
  });

  it('is the same for the same lesson and round', () => {
    const lessons = [lesson('a', [swipe(8), buckets, match])];
    expect(buildInterlude(lessons, 'a', 3)).toEqual(buildInterlude(lessons, 'a', 3));
  });

  it('the kinds of game take turns', () => {
    const lessons = [lesson('a', [swipe(8), buckets, match])];
    expect(new Set([0, 1, 2].map((r) => buildInterlude(lessons, 'a', r)?.game))).toEqual(new Set(['blitz', 'sort', 'pairs']));
  });

  it('every card knows its right answer', () => {
    const cards = buildInterlude([lesson('a', [swipe(8), choice()])], 'a')!.cards;
    for (const c of cards) {
      if (c.options.length) expect(c.options[c.answer]).toBe('sieben');
      else expect(c.answer).toBe(Number(c.text.split(' ')[1]) % 2 === 0 ? 1 : 0);
      expect(c.why).toBeTruthy();
    }
    const sorted = buildInterlude([lesson('a', [buckets])], 'a')!;
    expect(sorted.title).toBe('Sortiere.');
    for (const c of sorted.cards) expect(c.options[c.answer]).toBe(Number(c.text.split(' ')[1]) % 2 ? 'ungerade' : 'gerade');
  });

  it('mixes the new lesson with earlier ones', () => {
    const cards = buildInterlude([lesson('old', [swipe(8)]), lesson('new', [swipe(8)])], 'new')!.cards;
    expect(cards).toHaveLength(INTERLUDE_CARDS);
    expect(cards.filter((c) => c.key.startsWith('new/'))).toHaveLength(INTERLUDE_CARDS / 2);
    expect(new Set(cards.map((c) => c.key)).size).toBe(cards.length);
  });

  it('asks only what can be understood on its own', () => {
    expect(buildInterlude([lesson('a', [
      { ...swipe(8), variants: { params: {} } },
      { ...swipe(8), visual: { widget: 'figure', params: {} } },
      { ...swipe(8), body: 'Sieh dir den Text an.' },
      choice({ params: { multiple: true, options: [{ label: 'a', correct: true }, { label: 'b', correct: true }, { label: 'c' }] } }),
    ])], 'a')).toBeNull();
  });

  it('asks for one gap of a cloze text at a time', () => {
    const cloze = { kind: 'problem', widget: 'cloze', prompt: 'Lücken', params: { text: 'Die [[Sonne]] scheint am [[Tag]] hell.', distractors: ['Nacht', 'Lampe'] } };
    const cards = buildInterlude([lesson('a', [cloze, swipe(4)])], 'a')!.cards.filter((c) => c.options.length);
    expect(cards.map((c) => c.options[c.answer]).sort()).toEqual(['Sonne', 'Tag']);
    for (const c of cards) expect(c.text).toMatch(/＿＿＿/);
  });

  it('leaves out pairs that could be matched in two ways', () => {
    const twins = { ...match, params: { pairs: [{ left: 'a', right: 'x' }, { left: 'b', right: 'x' }, { left: 'c', right: 'y' }, { left: 'd', right: 'z' }] } };
    expect(buildInterlude([lesson('a', [twins])], 'a')).toBeNull();
  });
});

describe('points and progress', () => {
  const day = '2026-03-02';
  const game = (i: number, over: Partial<InterludeEvent> = {}): InterludeEvent => ({ id: `i${i}`, ts: i, day, type: 'interlude_completed', topicId: 't', game: 'blitz', points: 100 + i, correct: 8, total: 8, durationMs: 60_000, ...over });

  it('a run of right answers pays more, up to a limit', () => {
    expect([1, 2, 5, 9].map((n) => interludePoints(n, false))).toEqual([10, 20, 50, 50]);
    expect(interludePoints(1, true)).toBe(15);
    expect(interludePoints(0, false)).toBe(10);
  });

  it('gives XP only for the first games of a day', () => {
    const events = Array.from({ length: INTERLUDES_WITH_XP + 4 }, (_, i) => game(i));
    expect(deriveProgress(events, day).xpTotal).toBe(INTERLUDES_WITH_XP * XP.interlude);
    expect(deriveProgress([...events, game(99, { day: addDays(day, 1) })], day).xpTotal).toBe((INTERLUDES_WITH_XP + 1) * XP.interlude);
  });

  it('counts as learning time but does not keep the streak alive on its own', () => {
    const p = deriveProgress([game(1)], day);
    expect(p.minutesToday).toBe(1);
    expect(p.streak.todayDone).toBe(false);
  });

  it('keeps the best score per course and kind of game', () => {
    expect(interludeRecord([game(1), game(5), game(2), game(3, { game: 'pairs', points: 40 }), game(4, { topicId: 'other', points: 999 })], 't')).toEqual({ played: 4, best: { blitz: 105, pairs: 40 } });
  });
});
