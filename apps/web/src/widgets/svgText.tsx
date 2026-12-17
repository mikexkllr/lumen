import type { ReactNode } from 'react';
import { figureText, type FigureLabel } from '@lumen/engine';
import { scripts } from '../lib/markdown.tsx';

/**
 * A label inside an SVG <text>: U_aus and 10^6 get real sub- and superscripts.
 * Shifted with dy and shifted back, because Firefox ignores baseline-shift.
 */
export function svgText(v: FigureLabel | undefined, locale: string): ReactNode {
  if (v === undefined) return null;
  const s = figureText(v, locale);
  if (!/[_^]/.test(s)) return s;
  let shift = 0;
  return scripts(s).map((p, i) => {
    const to = p.at === 'low' ? 3 : p.at === 'up' ? -4 : 0;
    const dy = to - shift;
    shift = to;
    return <tspan key={i} dy={dy || undefined} style={p.at === 'line' ? undefined : { fontSize: '0.75em' }}>{p.text}</tspan>;
  });
}
