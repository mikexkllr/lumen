// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ExprText } from '../src/components/ExprText.tsx';

afterEach(cleanup);
/** Text with powers marked as ⟨…⟩. */
const shown = (expr: string, values: Record<string, number> = {}, locale = 'de') => {
  const c = render(<p><ExprText expr={expr} values={values} locale={locale} /></p>).container;
  c.querySelectorAll('sup').forEach((s) => s.replaceWith(`⟨${s.textContent}⟩`));
  return c.textContent;
};

describe('ExprText', () => {
  it('sets signs, spaces and numbers the way they are printed', () => {
    expect(shown('a*x^2 + c', { a: 0.5, c: -2 })).toBe('0,5·x⟨2⟩ + (−2)');
    expect(shown('a*x^2 + c', { a: 0.5, c: 2 }, 'en')).toBe('0.5·x⟨2⟩ + 2');
    expect(shown('-(x - s)^2 + 4', { s: 3 })).toBe('−(x − 3)⟨2⟩ + 4');
    expect(shown('sqrt(1 - r/x) + sin(pi*x)', { r: 0.5 })).toBe('√(1 − 0,5/x) + sin(π·x)');
  });

  it('raises whole exponents, also with brackets inside', () => {
    expect(shown('100*(1 - 0.5^(x/k))', { k: 5 }, 'en')).toBe('100·(1 − 0.5⟨x/5⟩)');
    expect(shown('4*x^(-0.05)')).toBe('4·x⟨−0,05⟩');
    expect(shown('100*(1-(1-a/50)^x)', { a: 5 })).toBe('100·(1 − (1 − 5/50)⟨x⟩)');
    expect(shown('x^n/(5^n+x^n)', { n: 2 })).toBe('x⟨2⟩/(5⟨2⟩ + x⟨2⟩)');
  });

  it('leaves function names alone even when they contain the letter of a slider', () => {
    expect(shown('exp(-e*x)', { e: 3, x: 1 })).toBe('exp(−3·1)');
  });
});
