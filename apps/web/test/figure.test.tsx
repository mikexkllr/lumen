// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FIGURE_SAMPLES } from '@lumen/engine';
import { Visual } from '../src/widgets/index.tsx';

afterEach(cleanup);

describe('figure scenes', () => {
  for (const locale of ['de', 'en']) {
    it(`draws every sample without a broken number (${locale})`, () => {
      for (const s of FIGURE_SAMPLES) {
        const { container, unmount } = render(<Visual widget="figure" params={s.params} locale={locale} />);
        const fig = container.querySelector('.fig');
        expect(fig, s.title).not.toBeNull();
        // a picture, hidden from screen readers, with its description next to it
        expect(fig!.getAttribute('aria-hidden'), s.title).toBe('true');
        expect(fig!.children.length, s.title).toBeGreaterThan(0);
        expect(container.querySelector('figcaption')?.textContent?.length ?? 0, s.title).toBeGreaterThan(8);
        // no coordinate or label may come out as NaN / undefined
        const html = fig!.innerHTML.replace(/<annotation[^>]*>.*?<\/annotation>/gs, '');
        expect(html, s.title).not.toMatch(/NaN|undefined|Infinity/);
        unmount();
      }
    });
  }

  it('keeps the figure out of the tab order', () => {
    const { container } = render(<Visual widget="figure" params={{ scene: 'dice', values: [2, 5] }} locale="de" />);
    expect(container.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0);
  });
});

describe('a broken picture', () => {
  it('is left out instead of taking the screen down', () => {
    const { container } = render(<Visual widget="figure" params={{ scene: 'dice', values: [9] }} locale="de" />);
    expect(container.querySelector('.fig')).toBeNull();
  });
});
