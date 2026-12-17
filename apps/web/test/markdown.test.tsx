// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { inline, Markdown } from '../src/lib/markdown.tsx';

afterEach(cleanup);
const html = (text: string) => render(<p>{inline(text)}</p>).container;
const fracs = (text: string) => [...html(text).querySelectorAll('.math annotation')].map((a) => a.textContent);

describe('fractions in running text', () => {
  it('sets a plain fraction like a written one', () => {
    expect(fracs('Du isst 3/4 der Pizza.')).toEqual(['\\tfrac{3}{4}']);
    expect(fracs('Was ist 1/2 + 1/4?')).toEqual(['\\tfrac{1}{2}', '\\tfrac{1}{4}']);
    expect(fracs('(2/3) = 4/6, also −1/2')).toEqual(['\\tfrac{2}{3}', '\\tfrac{4}{6}', '\\tfrac{1}{2}']);
    expect(fracs('1/2')).toEqual(['\\tfrac{1}{2}']);
    expect(fracs('also 1/206 265 Radiant')).toEqual(['\\tfrac{1}{206\\,265}']);
    expect(fracs('1/100 = 10 000/1 000 000.')).toEqual(['\\tfrac{1}{100}', '\\tfrac{10\\,000}{1\\,000\\,000}']);
    expect(fracs('2 3/4 Liter')).toEqual(['\\tfrac{3}{4}']);
  });

  it('keeps the words around it', () => {
    const c = html('Du isst 3/4 der Pizza.');
    expect(c.textContent).toContain('Du isst ');
    expect(c.textContent).toContain(' der Pizza.');
  });

  it('leaves everything alone that is not a fraction', () => {
    for (const text of ['60 km/h schnell', 'Netz 192.168.0.1/24', 'Schuljahr 2024/25', 'eine 50/50-Chance', 'Datei a/b/c', 'TCP/IP', '1/2/3', 'Wert 3/4x', '12,5/100']) {
      expect(fracs(text), text).toEqual([]);
      // (a number and its unit are joined by a no-break space)
      expect(html(text).textContent?.replace(/\u00a0/g, ' '), text).toBe(text);
    }
  });

  it('does not touch code or written math', () => {
    expect(fracs('`1/2` bleibt Code')).toEqual([]);
    expect(fracs('$\\frac{1}{2}$ bleibt')).toEqual(['\\frac{1}{2}']);
  });

  it('works inside bold text and lists', () => {
    expect(fracs('**Genau 2/5** davon')).toEqual(['\\tfrac{2}{5}']);
    const { container } = render(<Markdown text={'- 1/3 Saft\n- 2/3 Wasser'} />);
    expect(container.querySelectorAll('li .math')).toHaveLength(2);
  });
});
