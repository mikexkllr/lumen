import { describe, expect, it } from 'vitest';
import { buildTutorContext, ProblemStepSchema, resolveProblem, ruleReply, simCompute, tutorMessages, type Lesson, type ProblemStep } from '@lumen/engine';
import { learnedChecks, lessonNote, lessonSupport, workedExamples } from '../src/lib/scaffolding.ts';

const task = ProblemStepSchema.parse({
  id: 'subtract', kind: 'problem', widget: 'numeric', prompt: '100 − {{x}}?',
  variants: { params: { x: 'int[10,90]' }, defaults: { x: 30 } },
  answer: { value: '{{100-x}}' }, explanation: '100 − {{x}} = {{100-x}}.',
}) as ProblemStep;
const first = { group: 'credit', id: 'credit~c1', locale: 'de', depth: 1, steps: [{ kind: 'explain', id: 'idea', body: 'Tilgen senkt die Schuld.' }] } as Lesson;
const second = { ...first, id: 'credit~c2', steps: [task] };

describe('learning support', () => {
  it('carries only earlier theory in the same language and group across a split', () => {
    const parts = [first, { ...first, group: 'other', steps: [] }, { ...first, locale: 'en', steps: [] }, second];
    expect(lessonSupport(second, parts).get(task.id)).toMatchObject({ opening: true, firstCalculation: true, idea: first.steps[0] });
    expect(lessonSupport(second, [second, first]).get(task.id)?.idea).toBeUndefined();
    expect(lessonSupport({ ...second, mode: 'game' }, parts).size).toBe(0);
  });

  it('only offers recall terms from earlier explanations or completed lessons', () => {
    const known = { ...first, steps: [{ kind: 'explain' as const, id: 'one', body: '**Zähler** und **Nenner**' }] };
    const next = { ...second, steps: [{ kind: 'explain' as const, id: 'two', body: 'Ein **Bruch** beschreibt einen Anteil.' },
      { kind: 'explain' as const, id: 'later', body: '**Quotient** und **Divisor**' }] };
    expect(learnedChecks(next, [known, next], new Set()).has('two')).toBe(false);
    const check = learnedChecks(next, [known, next], new Set([known.id])).get('two');
    expect(new Set(check?.options)).toEqual(new Set(['Bruch', 'Zähler', 'Nenner']));
  });

  it('includes the revealed explanation and card backs in the recap for Lux', () => {
    const note = lessonNote({ id: 'idea', kind: 'explain', body: 'Ein Ganzes', reveal: { body: 'Gleiche Teile' },
      visual: { widget: 'flip', interactive: true, params: { cards: [
        { icon: '↑', front: 'Zähler', back: 'Gefärbte Teile' }, { icon: '↓', front: 'Nenner', back: 'Alle Teile' },
      ] } } });
    for (const word of ['Gleiche Teile', 'Gefärbte Teile', 'Alle Teile']) expect(note).toContain(word);
  });

  it('uses distinct examples with a different answer, even with multiple possible inputs', () => {
    const rp = resolveProblem(task);
    const examples = workedExamples(rp);
    expect(examples).toHaveLength(3);
    expect(new Set(examples.map((e) => e.prompt)).size).toBe(3);
    for (const e of examples) expect(Number(e.answer.value)).not.toBe(70);
    expect(workedExamples(resolveProblem({ ...task, answer: { value: 70 } }))).toEqual([]);
  });

  it('grounds Lux in the experiment and guards the offline example', () => {
    const ctx = { ...buildTutorContext(resolveProblem(task), { input: '' }, { status: 'unanswered', attempts: 0, hintsShown: 0 }),
      observation: 'Getilgt 40 €', lessonNote: 'Tilgen senkt die Schuld.', example: '100 − 40 = 60.' };
    const prompt = tutorMessages(ctx, [], 'Warum?')[0].content;
    for (const value of [ctx.observation, ctx.lessonNote, ctx.example]) expect(prompt).toContain(value);
    expect(ruleReply(ctx, 'example')).toContain(ctx.example);
    expect(ruleReply({ ...ctx, example: '100 − 30 = 70.' }, 'example')).not.toContain('70');
  });

  it('balances deposits and debt, reverses net payments and separates extra interest', () => {
    expect(simCompute({ controls: {}, scene: 'repayment' }, { paid: 100 })).toEqual({ balance: 0, debt: 0 });
    for (const back of [0, 50, 80, 120]) {
      const { forward, reverse } = simCompute({ controls: {}, scene: 'netting' }, { back });
      expect(forward - reverse).toBe(80 - back);
      expect(Math.min(forward, reverse)).toBe(0);
    }
    expect(simCompute({ controls: {}, scene: 'loanRate' }, { rate: 4 })).toEqual({ interest: 40, extra: 20 });
  });
});
