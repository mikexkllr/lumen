// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChoiceView } from '../src/widgets/Inputs.tsx';

afterEach(cleanup);

describe('choice options', () => {
  it('are buttons named by their label – also with a formula in it', () => {
    const params = { shuffle: false, multiple: false, layout: 'list', options: [{ label: 'Hase', correct: true }, { label: '$\\frac{1}{2}$ davon' }, { label: '3/4 der Pizza' }] };
    const state = { order: ['a', 'b', 'c'], selected: [] as string[] };
    render(<ChoiceView params={params as never} state={state as never} dispatch={() => {}} readOnly={false} locale="de" labelledBy="q" />);
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toHaveLength(3);
    expect(screen.getByRole('button', { name: /Hase/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /davon/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /der Pizza/ })).toBeTruthy();
  });
});
