/** A formula as authors write it for the computer (`100*(1-0.5^(x/5))`), set the way people read it. */
import { Fragment, type ReactNode } from 'react';
import { formatNumber } from '@lumen/engine';

/** Where the bracket that opens at `from` closes. */
function closing(s: string, from: number): number {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

/** Signs and numbers in print; powers stay as `^`. Values stand in for the letters of the sliders. */
export function printedExpr(expr: string, locale: string, values: Record<string, number> = {}): string {
  const de = locale.startsWith('de');
  return expr
    .replace(/\s+/g, '')
    .replace(/\*\*/g, '^')
    .replace(/(\d)\.(\d)/g, (m) => (de ? m.replace('.', ',') : m))
    .replace(/\bpi\b/g, 'π')
    .replace(/\bsqrt\(/g, '√(')
    .replace(/[A-Za-z]\w*/g, (m) => {
      if (!Object.hasOwn(values, m)) return m;
      const n = formatNumber(values[m], locale);
      return values[m] < 0 ? `(${n})` : n;
    })
    .replace(/(?<=[\p{L}\d)])([+-])(?=.)/gu, ' $1 ')
    .replace(/-/g, '−')
    .replace(/\*/g, '·');
}

export function ExprText({ expr, values, locale }: { expr: string; values?: Record<string, number>; locale: string }) {
  const s = printedExpr(expr, locale, values);
  const out: ReactNode[] = [];
  let from = 0;
  for (let i = s.indexOf('^'); i >= 0; i = s.indexOf('^', from)) {
    let end: number, up: string;
    if (s[i + 1] === '(' && closing(s, i + 1) > 0) {
      end = closing(s, i + 1) + 1;
      up = s.slice(i + 2, end - 1);
    } else {
      up = /^\s?−?\s?(?:[\d.,]+|\p{L}+)/u.exec(s.slice(i + 1))?.[0] ?? '';
      end = i + 1 + up.length;
    }
    out.push(<Fragment key={from}>{s.slice(from, i)}</Fragment>, <sup key={i}>{up.replace(/\s/g, '').replace(/\^/g, '')}</sup>);
    from = Math.max(end, i + 1);
  }
  return <>{out}{s.slice(from)}</>;
}
