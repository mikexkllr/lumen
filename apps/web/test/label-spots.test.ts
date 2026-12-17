import { describe, expect, it } from 'vitest';
import { labelSpots } from '../src/widgets/Graphs.tsx';

const box = (p: { label: string; at: { x: number; y: number; left: boolean } }) => {
  const w = p.label.length * 5.8;
  return [p.at.left ? p.at.x - w : p.at.x, p.at.y - 11, p.at.left ? p.at.x : p.at.x + w, p.at.y + 3];
};

describe('labelSpots', () => {
  it('keeps the usual place up and to the right when there is room', () => {
    expect(labelSpots([{ cx: 50, cy: 100, label: 'A' }], 340, 300)[0].at).toEqual({ x: 61, y: 90, left: false });
  });

  it('goes to the left at the right edge', () => {
    expect(labelSpots([{ cx: 330, cy: 100, label: '(8 | 6)' }], 340, 300)[0].at.left).toBe(true);
  });

  it('stays off the numbers of the x axis: (0 | 0) and (1 | 0) side by side', () => {
    const at = labelSpots([{ cx: 170, cy: 150, label: 'O (0 | 0)' }, { cx: 225, cy: 150, label: 'A (1 | 0)' }], 340, 300, [0, 155, 340, 168]).map((p) => p.at);
    expect(at.map((a) => a.y)).toEqual([140, 140]);
  });

  it('two points in a row do not write over each other', () => {
    const at = (x: number, y: number) => ({ cx: 24 + x * 35, cy: 300 - y * 35, label: `(${x} | ${y})` });
    for (const group of [[at(6, 6), at(8, 6)], [at(6, 6), at(7, 5), at(7, 7), at(8, 6)]]) {
      const boxes = labelSpots(group, 340, 310).map(box);
      for (const a of boxes) for (const b of boxes) if (a !== b) expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false);
    }
  });
});
