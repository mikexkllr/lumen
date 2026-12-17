import { describe, expect, it } from 'vitest';
import { checkProblem, initialState, isCorrect, resolveProblem } from '../src/runtime.ts';
import { referenceSolve } from '../src/solver.ts';
import { ProblemStepSchema, type ProblemStep } from '../src/schema.ts';
import { GAME_WIDGETS, getWidget } from '../src/widgets/registry.ts';
import { atomsOf, reactionSolve } from '../src/widgets/reaction.ts';
import { bondsSolutions } from '../src/widgets/bonds.ts';
import { codeAnswer, codeCandidates } from '../src/widgets/codebreak.ts';
import { racerLine } from '../src/widgets/racer.ts';
import { qubitRun, qubitSame } from '../src/widgets/qubit.ts';
import { laserTrace } from '../src/widgets/laser.ts';
import { GAME_SAMPLES } from '../src/widgets/gameSamples.ts';

const step = (s: Record<string, unknown>): ProblemStep => ({ ...ProblemStepSchema.parse({ kind: 'problem', prompt: 'Test', ...s }), id: 't/s1' }) as ProblemStep;

describe('games', () => {
  for (const [widget, params] of Object.entries(GAME_SAMPLES)) {
    it(`${widget}: is solvable, does not start solved and tells what it shows`, () => {
      const rp = resolveProblem(step({ widget, params }));
      const s0 = initialState(rp);
      expect(isCorrect(rp, s0)).toBe(false);
      const sol = referenceSolve(rp);
      expect(sol, 'solution').not.toBeNull();
      expect(isCorrect(rp, sol!.state)).toBe(true);
      const w = getWidget(widget)!;
      expect(w.lint?.(rp.params as never, undefined, 'de') ?? []).toEqual([]);
      for (const l of ['de', 'en']) for (const s of [s0, sol!.state]) expect(w.describe!(s as never, rp.params as never, l).length).toBeGreaterThan(20);
      if (w.outcome) {
        expect(w.outcome(s0 as never, rp.params as never)).toBeNull();
        expect(w.outcome(sol!.state as never, rp.params as never)).toBe('won');
      }
      // states are plain data: the player stores and restores them
      expect(JSON.parse(JSON.stringify(sol!.state))).toEqual(sol!.state);
    });

    it(`${widget}: survives random play without an invalid state`, () => {
      const rp = resolveProblem(step({ widget, params }));
      const w = getWidget(widget)!;
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let game = 0; game < 6; game++) {
        let s = initialState(rp);
        for (let i = 0; i < 60; i++) {
          const acts = w.actions!(s as never, rp.params as never);
          if (!acts.length) break;
          s = w.applyAction(s as never, acts[Math.floor(rnd() * acts.length)] as never, rp.params as never);
          expect(w.validateState!(s as never, rp.params as never)).toEqual([]);
        }
        if (w.outcome?.(s as never, rp.params as never) === 'lost') {
          expect(w.isAnswered!(s as never, rp.params as never)).toBe(true);
          expect(checkProblem(rp, s).feedback?.text.length ?? 0).toBeGreaterThan(10);
        }
      }
    });
  }

  it('every game is registered', () => {
    for (const g of GAME_WIDGETS) expect(getWidget(g), g).toBeDefined();
  });
});

describe('codebreak', () => {
  it('counts exact and misplaced symbols without counting one twice', () => {
    expect(codeAnswer([0, 0, 1, 2], [0, 1, 0, 0])).toEqual({ exact: 1, near: 2 });
    expect(codeAnswer([1, 2, 3], [1, 2, 3])).toEqual({ exact: 3, near: 0 });
  });
  it('keeps only codes that explain every answer', () => {
    const p = { colors: 3, secret: [0, 1], tries: 3, clues: [], distinct: false } as never;
    expect(codeCandidates(p, [[0, 0]])).toContainEqual([0, 1]);
    expect(codeCandidates(p, [[0, 0]])).not.toContainEqual([0, 0]);
  });
});

describe('racer', () => {
  it('walks straight lines square by square', () => {
    expect(racerLine([0, 0], [3, 0])).toEqual([[1, 0], [2, 0], [3, 0]]);
  });
  it('undo restores position, speed and stars', () => {
    const rp = resolveProblem(step({ widget: 'racer', params: { map: ['S*......F', '.........', '.........'], maxMoves: 9, gravity: 0 } }));
    const w = getWidget('racer')!;
    const p = rp.params as never;
    const a = w.applyAction(initialState(rp) as never, { type: 'push', ax: 1, ay: 0 } as never, p);
    const b = w.applyAction(a, { type: 'push', ax: 1, ay: 0 } as never, p);
    expect(w.applyAction(b, { type: 'undo' } as never, p)).toEqual(a);
  });
  it('a landing with gravity counts only when slow enough', () => {
    const map = ['S......', '.......', '.......', '.......', '.......', '.......', '...F...'];
    const rp = resolveProblem(step({ widget: 'racer', params: { map, gravity: 1, landing: 1, maxMoves: 14 } }));
    const sol = referenceSolve(rp)!;
    expect(isCorrect(rp, sol.state)).toBe(true);
  });
});

describe('reaction', () => {
  it('reads formulas with brackets and charges', () => {
    expect(atomsOf('Fe2(SO4)3')).toEqual({ Fe: 2, S: 3, O: 12 });
    expect(atomsOf('MnO4^-')).toEqual({ Mn: 1, O: 4, '±': -1 });
    expect(atomsOf('SO4^2-')).toEqual({ S: 1, O: 4, '±': -2 });
  });
  it('finds the smallest whole numbers', () => {
    const r = (left: string[], right: string[], max = 9) => reactionSolve({ left, right, max } as never);
    expect(r(['H2', 'O2'], ['H2O'])).toEqual([2, 1, 2]);
    expect(r(['C3H8', 'O2'], ['CO2', 'H2O'])).toEqual([1, 5, 3, 4]);
    expect(r(['Fe', 'O2'], ['Fe2O3'])).toEqual([4, 3, 2]);
  });
  it('balanced but not reduced is told apart', () => {
    const rp = resolveProblem(step({ widget: 'reaction', params: { left: ['H2', 'O2'], right: ['H2O'] } }));
    expect(checkProblem(rp, { n: [4, 2, 4] }).correct).toBe(false);
    expect(checkProblem(rp, { n: [4, 2, 4] }).feedback?.text).toMatch(/kleineren Zahlen/);
  });
});

describe('bonds', () => {
  it('benzene has exactly two ways – the resonance of the ring', () => {
    const atoms = Array.from({ length: 6 }, (_v, i) => ({ el: 'C', x: Math.cos((i * Math.PI) / 3), y: Math.sin((i * Math.PI) / 3), bonds: 3 }));
    expect(bondsSolutions({ atoms, maxOrder: 3, style: 'atoms' } as never, 5).length).toBe(2);
  });
});

describe('qubit', () => {
  it('H twice is nothing, and a common phase does not matter', () => {
    expect(qubitRun(1, ['H 0', 'H 0'])).toEqual([[1, 0], [0, 0]]);
    expect(qubitSame(qubitRun(1, ['X 0', 'Z 0']), qubitRun(1, ['X 0']))).toBe(true);
    expect(qubitSame(qubitRun(1, ['H 0', 'Z 0']), qubitRun(1, ['H 0']))).toBe(false);
    expect(qubitSame(qubitRun(1, ['H 0', 'Z 0']), qubitRun(1, ['H 0']), true)).toBe(true);
  });
  it('builds a Bell pair', () => {
    const v = qubitRun(2, ['H 0', 'CX 0 1']).map(([re]) => Math.round(re * 1000) / 1000);
    expect(v).toEqual([0.707, 0, 0, 0.707]);
  });
});

describe('laser', () => {
  it('splits at a beam splitter and stops at walls', () => {
    const p = { map: ['..T..', '>.+.T', '..#..'] } as never;
    expect([...laserTrace(p, {}).lit].sort()).toEqual(['2,0', '4,1']);
  });
});

describe('merge', () => {
  it('the same seed gives the same game', () => {
    const rp = resolveProblem(step({ widget: 'merge', params: GAME_SAMPLES.merge }));
    expect(initialState(rp)).toEqual(initialState(rp));
  });
});
