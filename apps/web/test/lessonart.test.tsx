// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ProblemStepSchema, type Lesson } from '@lumen/engine';
import { lessonPicture } from '../src/components/LessonArt.tsx';

const problem = (id: string, s: Record<string, unknown>) => ({ ...ProblemStepSchema.parse({ kind: 'problem', prompt: 'T', widget: 'numeric', answer: { value: 1 }, ...s }), id });
const lesson = (steps: unknown[]) => ({ id: 'c', steps }) as unknown as Lesson;
const table = { widget: 'figure', params: { scene: 'table', head: ['a', 'b'], rows: [['1', '2']] } };
const pie = { widget: 'figure', params: { scene: 'pie', parts: 4, shaded: 1 } };

describe('the picture of a lesson on the course path', () => {
  it('takes a drawn figure over a table, and an explain screen over a task', () => {
    expect(lessonPicture(lesson([problem('t/1', { visual: table }), problem('t/2', { visual: pie })]), 'de')).toEqual(pie.params);
    const explained = { kind: 'explain', id: 't/0', body: 'x', visual: { widget: 'figure', params: { scene: 'dots', n: 6 } } };
    expect(lessonPicture(lesson([problem('t/2', { visual: pie }), explained]), 'de')).toEqual(explained.visual.params);
  });

  it('falls back to a table, and to nothing without a figure', () => {
    expect(lessonPicture(lesson([problem('t/1', { visual: table })]), 'de')).toEqual(table.params);
    expect(lessonPicture(lesson([problem('t/1', {}), { kind: 'explain', id: 't/0', body: 'x', visual: { widget: 'slider', params: {} } }]), 'de')).toBeNull();
  });

  it('fills in the templates of a task with variants', () => {
    const p = problem('t/1', {
      variants: { params: { a: 'int[2,5]' }, defaults: { a: 3 } },
      visual: { widget: 'figure', params: { scene: 'dots', n: '{{a}}' } },
      answer: { value: '{{a}}' },
    });
    const n = (lessonPicture(lesson([p]), 'de') as { n: unknown }).n;
    expect(typeof n).toBe('number');
    expect(n).toBeGreaterThanOrEqual(2);
  });
});
