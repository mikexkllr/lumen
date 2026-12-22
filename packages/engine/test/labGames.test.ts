import { describe, expect, it } from 'vitest';
import { boundaryScore, boundaryWidget, readBeat, traceWires, wiresWidget } from '../src/index.ts';

const ctx = { locale: 'de', seed: 1 };

describe('series circuits', () => {
  it('distinguishes an open wire, a reversed diode and a closed loop', () => {
    const p = wiresWidget.params.parse({ map: ['─┐.', '.└←'], lamp: 2 });
    const first = wiresWidget.init(p, ctx);
    const turn = { type: 'turn', row: 1, col: 2 } as const;
    expect(traceWires(first, p).blocked).toBe(true);
    expect(wiresWidget.scope!(first, p)).toEqual({ blocked: true, connected: 3, lit: false });
    const open = wiresWidget.applyAction(first, turn, p);
    expect(traceWires(open, p).blocked).toBe(false);
    expect(wiresWidget.outcome!(open, p)).toBeNull();
    const closed = wiresWidget.applyAction(open, turn, p);
    expect(wiresWidget.outcome!(closed, p)).toBe('won');
    expect(wiresWidget.solve!(p, undefined, ctx)).toEqual(closed);
    expect(wiresWidget.applyAction(closed, { type: 'reset' }, p)).toEqual(first);
    expect(wiresWidget.applyAction(first, { type: 'turn', row: 1, col: 0 }, p)).toBe(first);
    expect(first.rows).toEqual(['─┐.', '.└←']);
  });

  it('requires the path to end at the lamp and preserves the kinds of tiles', () => {
    const p = wiresWidget.params.parse({ map: ['──', '──'], lamp: 2 });
    expect(wiresWidget.solve!(p, undefined, ctx)).toBeNull();
    expect(wiresWidget.validateState!({ rows: ['─┐', '└─'] }, p)).not.toEqual([]);
    expect(wiresWidget.params.safeParse({ map: ['─│', '───'] }).success).toBe(false);
    expect(wiresWidget.params.safeParse({ map: ['─│'], source: 2 }).success).toBe(false);
  });
});

describe('decision boundaries', () => {
  it('puts points on a sloped line in the upper class, including ties', () => {
    const p = boundaryWidget.params.parse({ triangles: [[2, 3], [8, 6]], circles: [[4, 4], [6, 3]], errors: 1 });
    const s = { left: 2, right: 7 };
    expect(boundaryScore(s, p)).toEqual({ hits: [true, true, false, true], errors: 1, won: true });
    expect(boundaryWidget.outcome!(s, { ...p, errors: 0 })).toBeNull();
    expect(boundaryWidget.applyAction(s, { type: 'set', side: 'left', value: 9 }, p)).toBe(s);
  });

  it('locks the two ends of a threshold and finds the lowest error count', () => {
    const p = boundaryWidget.params.parse({ triangles: [[2, 4]], circles: [[4, 2], [6, 3]], flat: true, errors: 1 });
    const s = boundaryWidget.applyAction(boundaryWidget.init(p, ctx), { type: 'set', side: 'left', value: 4 }, p);
    expect(s).toEqual({ left: 4, right: 4 });
    expect(boundaryWidget.solve!(p, undefined, ctx)).toEqual(s);
    expect(boundaryWidget.params.safeParse({ ...p, start: [1, 2] }).success).toBe(false);
    expect(boundaryWidget.params.safeParse({ ...p, circles: [[2, 4]] }).success).toBe(false);
  });
});

it('rejects trivial and impossible model-generated games before a Lux beat is shown', () => {
  for (const task of [
    { widget: 'wires', params: { map: ['─.─'] } },
    { widget: 'wires', params: { map: ['───'] } },
    { widget: 'boundary', params: { circles: [[3, 5]], triangles: [[3, 2]] } },
    { widget: 'boundary', params: { flat: true, start: [3, 3], circles: [[2, 1]], triangles: [[4, 6]] } },
  ]) {
    const result = readBeat(JSON.stringify({ say: ['Los!'], task: { ...task, prompt: 'Probier es aus.' }, nudges: ['Schau genau hin.'] }),
      { v: 1, job: 'beat', locale: 'de', index: 1, history: [] });
    expect(result).toHaveProperty('problems');
  }
});
