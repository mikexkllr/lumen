// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProblemStepSchema, resolveProblem, type ProblemStep } from '@lumen/engine';
import { workedExamples } from '../src/lib/scaffolding.ts';
import { LearningAid } from '../src/components/LearningAid.tsx';

vi.mock('../src/lib/store.tsx', async () => {
  const { translate } = await import('../src/lib/i18n.ts');
  return { useApp: () => ({ t: (key: Parameters<typeof translate>[1]) => translate('de', key) }) };
});

it('can explore a recap, switch examples and return to the idea without grading', () => {
  const step = ProblemStepSchema.parse({
    id: 'repay', kind: 'problem', widget: 'numeric', prompt: 'Tilge {{x}} €.',
    variants: { params: { x: 'int[10,90]' }, defaults: { x: 30 } },
    answer: { value: '{{100-x}}' }, explanation: '100 − {{x}} = {{100-x}}.',
  }) as ProblemStep;
  const examples = workedExamples(resolveProblem(step));
  const ask = vi.fn();
  const practice = vi.fn();
  const onExample = vi.fn();
  render(<LearningAid onPractice={practice} locale="de" support={{ opening: true, firstCalculation: true, idea: {
    kind: 'explain', id: 'intro', body: 'Verschiebe den Regler.',
    visual: { widget: 'sim', interactive: true, params: { scene: 'repayment' } },
  } }} examples={examples} ask={ask} onExample={onExample} />);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '40' } });
  expect(screen.getByRole('img', { name: /Restschuld/ }).getAttribute('aria-label')).toContain('Restschuld = 60');
  fireEvent.click(screen.getByText('Beispiel'));
  expect(onExample).toHaveBeenLastCalledWith(examples[0]);
  fireEvent.click(screen.getByText(/So geht/));
  expect(screen.getByText(examples[0].explanation!)).toBeTruthy();
  fireEvent.click(screen.getByText('Noch ein Beispiel'));
  expect(onExample).toHaveBeenLastCalledWith(examples[1]);
  expect(screen.queryByText(examples[0].explanation!)).toBeNull();
  fireEvent.click(screen.getByText('Üben ohne Bewertung'));
  expect(practice).toHaveBeenCalledWith(examples[1]);
  fireEvent.click(screen.getByText(/Genauer erklären/));
  expect(ask).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Idee'));
  expect(onExample).toHaveBeenLastCalledWith(undefined);
});
