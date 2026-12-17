// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { inline, Markdown, scripts } from '../src/lib/markdown.tsx';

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

describe('formulas', () => {
  it('gives a displayed formula its own block, even in the middle of a sentence', () => {
    const { container } = render(<Markdown text={'Die Zahl ist $$N = \\frac{3}{2}$$ Wie groß ist sie?'} />);
    expect(container.querySelector('p .katex-display')).toBeNull();
    expect([...container.querySelector('.md')!.children].map((c) => c.tagName)).toEqual(['P', 'DIV', 'P']);
    expect(container.querySelector('div.math-display .katex-display')).not.toBeNull();
  });

  it('never puts a block into a line', () => {
    expect(html('Label $$x^2$$').querySelector('.katex-display')).toBeNull();
  });
});

describe('subscripts and powers in running text', () => {
  const low = (text: string) => [...html(text).querySelectorAll('sub')].map((x) => `${x.previousSibling?.textContent?.slice(-1)}:${x.textContent}`);
  const up = (text: string) => [...html(text).querySelectorAll('sup')].map((x) => x.textContent);

  it('sets R_C, T_warm and x_1', () => {
    expect(low('Verstärkung ≈ R_C : R_E.')).toEqual(['R:C', 'R:E']);
    expect(low('T_warm − T_kalt, (x_1, x_{n+1})')).toEqual(['T:warm', 'T:kalt', 'x:1', 'x:n+1']);
  });

  it('sets powers', () => {
    expect(up('0,9^10 und e^x und 10^(1/12) und 10^-3')).toEqual(['10', 'x', '1/12', '−3']);
  });

  it('leaves names and code alone', () => {
    for (const text of ['snake_case', 'r_squared_x', 'a_', '`x_1`', '^_^']) expect(low(text), text).toEqual([]);
  });
});

describe('scripts', () => {
  it('splits sub- and superscripts and leaves file names alone', () => {
    expect(scripts('U_aus = A · (U₊ − U₋)')).toEqual([{ text: 'U', at: 'line' }, { text: 'aus', at: 'low' }, { text: ' = A · (U₊ − U₋)', at: 'line' }]);
    expect(scripts('R_DS(on) = 10 mΩ')[1]).toEqual({ text: 'DS(on)', at: 'low' });
    expect(scripts('e^(−δ · t)')[1]).toEqual({ text: '−δ · t', at: 'up' });
    expect(scripts('my_file_name')).toEqual([{ text: 'my_file_name', at: 'line' }]);
    expect(scripts('')).toEqual([{ text: '', at: 'line' }]);
  });
});
