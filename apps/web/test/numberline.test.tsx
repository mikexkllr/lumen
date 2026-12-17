import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { bigNumber, numberLineWidget } from '@lumen/engine';
import { NumberLineView, nameRows, thinLabels } from '../src/widgets/Manipulatives.tsx';

const line = (params: Record<string, unknown>) => {
  const p = numberLineWidget.params.parse(params);
  const html = renderToStaticMarkup(<NumberLineView params={p} state={numberLineWidget.init(p, { seed: 1, locale: 'de' })} dispatch={() => {}} readOnly={false} locale="de" />);
  return [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
};

describe('number line labels', () => {
  it('prints every number when there is room', () => {
    expect(line({ min: 0, max: 5, ticks: 1, labels: 'integers' })).toEqual(['0', '1', '2', '3', '4', '5']);
  });

  it('thins the numbers out when it gets tight', () => {
    expect(line({ min: -10, max: 21, ticks: 1, labels: 'integers' })).toEqual(['−10', '−5', '0', '5', '10', '15', '20']);
    expect(line({ min: 3, max: 6, ticks: 10, labels: 'decimals' })).toEqual(['3', '3,5', '4', '4,5', '5', '5,5', '6']);
  });

  it('never lets two printed numbers touch', () => {
    const all = Array.from({ length: 41 }, (_, i) => ({ v: i * 1000, x: 24 + i * 7.3, text: String(i * 1000) }));
    const kept = [...thinLabels(all, 14, 1)];
    for (let i = 1; i < kept.length; i++) expect(kept[i][0] - kept[i - 1][0]).toBeGreaterThan(kept[i][1].length * 14 * 0.55);
  });

  it('keeps names inside the frame and apart from each other', () => {
    const rows = nameRows([{ text: 'Milchstraße', at: 316 }, { text: 'Atom', at: 24 }, { text: 'Schlüssel', at: 280 }], 340);
    for (const r of rows) {
      expect(r.x - r.text.length * 3.9).toBeGreaterThanOrEqual(0);
      expect(r.x + r.text.length * 3.9).toBeLessThanOrEqual(340);
    }
    expect(rows.find((r) => r.text === 'Milchstraße')!.row).toBe(1);
  });

  it('does not repeat a number that a marker names', () => {
    expect(line({ min: 0, max: 5, ticks: 1, labels: 'integers', markers: [{ value: 0, label: '0' }, { value: 3, label: 'Ziel' }] })).toEqual(['0', '1', '2', '3', '4', '5', 'Ziel']);
  });
});

describe('bigNumber', () => {
  it('writes huge numbers the way people read them', () => {
    expect(bigNumber(1200000, 'de')).toBe('1.200.000');
    expect(bigNumber(1e14, 'de')).toBe('100 Billionen');
    expect(bigNumber(1e14, 'en')).toBe('100 trillion');
    expect(bigNumber(1e9, 'de')).toBe('1 Milliarde');
    expect(bigNumber(1.0000000000000002e30, 'de')).toBe('10³⁰');
    expect(bigNumber(4.32e25, 'de')).toBe('4,3 · 10²⁵');
    expect(bigNumber(0.25, 'de')).toBe('0,25');
  });
});
