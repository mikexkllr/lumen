// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EstimateView } from '../src/widgets/Micro.tsx';

afterEach(cleanup);
const params = { min: 0, max: 40, scale: 'linear', unit: 'cm' } as const;
const view = (answer?: unknown) => render(<EstimateView params={params as never} state={{ value: 12 } as never} dispatch={() => {}} readOnly={!!answer} locale="de" labelledBy="q" answer={answer} />).container;

describe('estimate slider', () => {
  it('shows no truth while the learner is still guessing', () => {
    const c = view();
    expect(c.querySelector('.est-truth')).toBeNull();
    expect(c.textContent).not.toMatch(/Genau/);
  });

  it('reveals the true value and the band that counted once the task is over', () => {
    const c = view({ value: 16, tolerance: 4 });
    const dot = c.querySelector<HTMLElement>('.est-truth')!;
    expect(dot).not.toBeNull();
    // 16 of 0…40 lies at 40 % of the track
    expect(dot.style.left).toContain('0.4000');
    const band = c.querySelector<HTMLElement>('.est-band')!;
    expect(band.style.left).toContain('0.3000');
    expect(band.style.width).toContain('0.2000');
    expect(c.querySelector('.est-exact')?.textContent).toBe('Genau: 16 cm');
  });
});
