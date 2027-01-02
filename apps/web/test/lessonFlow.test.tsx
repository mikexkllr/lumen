// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { deriveProgress, ProblemStepSchema } from '@lumen/engine';
import { AppContext } from '../src/lib/context.ts';
import { DEFAULT_SETTINGS } from '../src/lib/settings.ts';
import { translate } from '../src/lib/i18n.ts';
import { Player } from '../src/screens/Player.tsx';
import { Visual } from '../src/widgets/index.tsx';

vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ authorize: vi.fn() }) }));
(Element.prototype as { animate?: unknown }).animate = undefined;
afterEach(cleanup);

function mount(task: object) {
  const lesson = { id: 'demo', title: 'Demo', locale: 'de', group: 'demo', depth: 1,
    steps: [ProblemStepSchema.parse({ kind: 'problem', id: 'trial', ...task })] };
  const today = '2027-01-02';
  const done = vi.fn();
  const app = {
    settings: { ...DEFAULT_SETTINGS, locale: 'de', voice: false, tutor: false, reduceMotion: 'reduce', sound: false, haptics: false, seenTips: ['hello', 'help'] },
    t: (key: Parameters<typeof translate>[1]) => translate('de', key), updateSettings: vi.fn(),
    addEvents: vi.fn(() => []), events: [], today, progress: deriveProgress([], today),
    lib: { concept: async () => lesson, topic: async () => ({ concepts: [lesson] }),
      catalog: { topics: [], paths: [], skills: [], concepts: { demo: { ...lesson, topicId: 'math', steps: 1, problems: 1, srsCards: [] } }, groups: { demo: ['demo'] }, locale: 'de' } },
  };
  render(<AppContext.Provider value={app}><Player mode={{ kind: 'lesson', conceptId: 'demo', sample: true }} onSampleDone={done} /></AppContext.Provider>);
  return { done, app };
}

it('keeps both marks visible without grading even a distant guess', async () => {
  const { done } = mount({ widget: 'estimate', prompt: 'Wie viel?', params: { min: 0, max: 100 }, answer: { value: 40 }, explanation: 'Vier Zehntel.' });
  const slider = await screen.findByRole<HTMLInputElement>('slider');
  fireEvent.change(slider, { target: { value: '950' } });
  fireEvent.click(screen.getByText('Vergleichen'));
  expect(slider.value).toBe('950');
  expect(document.querySelector('.est-exact')?.textContent).toContain('40');
  fireEvent.click(screen.getByText('Weiter'));
  expect(done).toHaveBeenCalledWith([expect.objectContaining({ problem: false })]);
});

it('isolates practice attempts and restores the original draft', async () => {
  const { app, done } = mount({ widget: 'numeric', prompt: 'Tilge {{x}} €.',
    variants: { params: { x: 'int[10,90]' }, defaults: { x: 30 } },
    answer: { value: '{{100-x}}' }, explanation: '100 − {{x}} = {{100-x}}.' });
  const start = await screen.findByText('Üben ohne Bewertung');
  const field = () => document.querySelector<HTMLInputElement>('.num-input input')!;
  fireEvent.change(field(), { target: { value: '13' } });
  fireEvent.click(start);
  expect(document.querySelectorAll('.num-input input')).toHaveLength(1);
  expect(field().value).toBe('');
  fireEvent.change(field(), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Beispiel testen'));
  expect(document.querySelector('.practice-note strong')).toBeTruthy();
  fireEvent.click(screen.getByText('Zur Aufgabe'));
  expect(field().value).toBe('13');
  expect(app.addEvents).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();
});

it('connects the fraction model, percentage and Lux feedback', () => {
  const lesson = parse(readFileSync(import.meta.dirname + '/../../../content/topics/brueche/concepts/parts.yaml', 'utf8'));
  const step = lesson.steps.find((s: { id: string }) => s.id === 's2');
  const change = vi.fn();
  render(<Visual {...step.visual} watch={step.watch} locale="de" onChange={change} />);
  fireEvent.click(screen.getByLabelText('Teil 2 von 4'));
  expect(document.querySelector('.visual-reaction')?.textContent).toContain('4/8');
  expect(change.mock.lastCall?.[0].description).toContain('4/8');
  fireEvent.click(screen.getByText('8 Teile'));
  for (let i = 1; i <= 4; i++) fireEvent.click(screen.getByLabelText(`Teil ${i} von 8`));
  expect(screen.getByText('= 50 %')).toBeTruthy();
  expect(document.querySelector('.visual-reaction')?.textContent).toContain('4/8');
});
