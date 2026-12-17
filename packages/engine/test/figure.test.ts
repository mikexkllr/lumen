import { describe, expect, it } from 'vitest';
import { compileContent } from '../src/compile.ts';
import { runEvals } from '../src/evals.ts';
import { resolveProblem } from '../src/runtime.ts';
import { ProblemStepSchema, type ProblemStep } from '../src/schema.ts';
import { FIGURE_SCENES, figureLabels, figureWidget, lensImage, moleculeOf, nodeLayers, plotValue, rayPath, type FigureParams } from '../src/widgets/figure.ts';
import { FIGURE_SAMPLES } from '../src/widgets/figure-samples.ts';
import { getWidget } from '../src/widgets/registry.ts';

const parse = (p: unknown) => figureWidget.params.parse(p) as FigureParams;
const lint = (p: unknown, locale = 'de') => (figureWidget.lint?.(parse(p), undefined, locale) ?? []).map((i) => `${i.level}:${i.code}`);
const say = (p: unknown, locale = 'de') => figureWidget.describe({}, parse(p), locale);

describe('figure: the picture that goes with a task', () => {
  it('is registered and never asks for an answer', () => {
    expect(getWidget('figure')).toBe(figureWidget);
    expect(figureWidget.interactive).toBe(false);
    expect(figureWidget.answer).toBeUndefined();
  });

  it('has a sample for every scene, and every sample is valid, clean and described in both languages', () => {
    const scenes = new Set(FIGURE_SAMPLES.map((s) => (s.params as { scene: string }).scene));
    for (const scene of FIGURE_SCENES) expect(scenes, `no sample for scene ${scene}`).toContain(scene);
    for (const s of FIGURE_SAMPLES) {
      expect(lint(s.params), s.title).toEqual([]);
      for (const locale of ['de', 'en']) {
        const text = say(s.params, locale);
        expect(text.length, `${s.title} (${locale})`).toBeGreaterThan(8);
        expect(text, s.title).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });

  it('describes what the learner sees', () => {
    expect(say({ scene: 'tape', rows: [{ parts: [{ size: 3, text: '3 €' }, { size: 5, text: '?' }], total: '8 €' }] })).toBe('Streifenmodell: 3 € | ? (zusammen 8 €).');
    expect(say({ scene: 'dots', rows: 3, cols: 4 }, 'en')).toMatch(/3 rows of 4/);
    expect(say({ scene: 'shapes', items: [{ shape: 'circle', w: 30, labels: { dia: '30 cm' } }, { shape: 'circle', w: 20, n: 2, labels: { dia: '20 cm' } }] })).toMatch(/Kreis \(Durchmesser 30 cm\), 2 × Kreis/);
    expect(say({ scene: 'atom', symbol: 'Na', shells: [2, 8, 1] })).toMatch(/2, 8, 1 Elektronen/);
    expect(say({ scene: 'circuit', source: '9 V', parts: [{ kind: 'resistor', label: '100 Ω' }, { kind: 'lamp' }] }, 'en')).toMatch(/resistor 100 Ω in series with lamp/i);
  });

  it('rejects unknown scenes and unknown keys', () => {
    expect(() => parse({ scene: 'hologram' })).toThrow();
    expect(() => parse({ scene: 'dice', values: [3], colour: 'red' })).toThrow();
    expect(() => parse({ scene: 'dice', values: [7] })).toThrow();
  });

  it('lints pictures that cannot be drawn or read', () => {
    expect(lint({ scene: 'dots', caption: 'leer' })).toContain('error:figure.dots');
    expect(lint({ scene: 'dots', rows: 2, cols: 3, marked: 9 })).toContain('error:figure.dots');
    expect(lint({ scene: 'table', rows: [[1, 2], [3]] })).toContain('error:figure.table');
    expect(lint({ scene: 'table', rows: [[1, 2]], marked: [[4, 0]] })).toContain('error:figure.table');
    expect(lint({ scene: 'cells', items: [1, 2], pointers: [{ at: 5, label: 'i' }] })).toContain('error:figure.cells');
    expect(lint({ scene: 'nodes', nodes: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] })).toContain('error:figure.nodes');
    expect(lint({ scene: 'nodes', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'x' }] })).toContain('error:figure.nodes');
    expect(lint({ scene: 'nodes', layout: 'graph', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', x: 1, y: 1 }] })).toContain('error:figure.nodes');
    expect(lint({ scene: 'scale', min: 5, max: 5 })).toContain('error:figure.scale');
    expect(lint({ scene: 'scale', min: 0, max: 10, marks: [{ at: 12 }] })).toContain('error:figure.scale');
    expect(lint({ scene: 'molecule', caption: 'nichts' })).toContain('error:figure.molecule');
    expect(lint({ scene: 'plot', x: [0, 4], y: [0, 4], fns: [{ expr: 'x^2' }] })).toContain('error:figure.plot');
    expect(lint({ scene: 'venn', sets: [{ label: 'A' }, { label: 'B' }], regions: [{ in: [2], label: 3 }] })).toContain('error:figure.venn');
    expect(lint({ scene: 'venn', sets: [{ label: 'A' }, { label: 'B' }], regions: [{ in: [0, 1], label: 3 }, { in: [1, 0], label: 4 }] })).toContain('error:figure.venn');
    expect(lint({ scene: 'plot', x: [4, 0], y: [0, 4] })).toContain('error:figure.plot');
    expect(lint({ scene: 'code', code: 'a = 1', marked: [3] })).toContain('error:figure.code');
    expect(lint({ scene: 'bars', max: 2, items: [{ label: 'a', value: 3 }] })).toContain('error:figure.bars');
    expect(lint({ scene: 'net', layers: [2, 2], labels: ['in'] })).toContain('error:figure.net');
    expect(lint({ scene: 'pie', slices: [{ value: 0 }, { value: 0 }] })).toContain('error:figure.pie');
    expect(lint({ scene: 'code', code: `x = ${'1 + '.repeat(20)}1` })).toContain('warning:visual.labels');
  });

  it('checks the new scenes and fields', () => {
    expect(lint({ scene: 'fractions', items: [{ parts: 3, shaded: 4 }] })).toContain('error:figure.fractions');
    expect(lint({ scene: 'fractions', items: [{ parts: 20, shaded: 1 }] })).toContain('warning:visual.dense');
    expect(lint({ scene: 'area', cols: [{ size: 1 }, { size: 1 }], rows: [{ size: 1 }], cells: [[1]] })).toContain('error:figure.area');
    expect(lint({ scene: 'area', cols: [{ size: 1 }], rows: [{ size: 1 }], marked: [[0, 3]] })).toContain('error:figure.area');
    expect(lint({ scene: 'angles', rays: [0, 90], arcs: [{ from: 0, to: 2 }] })).toContain('error:figure.angles');
    expect(lint({ scene: 'angles', rays: [0, 90], names: ['A'] })).toContain('error:figure.angles');
    expect(lint({ scene: 'lever', length: 2, pivot: 3 })).toContain('error:figure.lever');
    expect(lint({ scene: 'lever', length: 2, pivot: 1, loads: [{ at: 2.5 }] })).toContain('error:figure.lever');
    expect(lint({ scene: 'scale', min: 0, max: 10, jumps: [{ from: 2, to: 12 }] })).toContain('error:figure.scale');
    expect(lint({ scene: 'scale', min: 0, max: 10, denominator: 4, numbers: 'pow10' })).toContain('error:figure.scale');
    expect(lint({ scene: 'tape', rows: [{ parts: [{ size: 1, n: 3 }], braces: [{ from: 0, to: 3, label: 'x' }] }] })).toContain('error:figure.tape');
    expect(lint({ scene: 'tape', rows: [{ parts: [{ size: 1, n: 20 }, { size: 1, n: 10 }] }] })).toContain('warning:visual.dense');
    expect(lint({ scene: 'blocks', groups: [{ hundreds: 9, tens: 20, ones: 20 }] })).toContain('warning:visual.dense');
  });

  it('checks triangles from side lengths, numbers in scale ends and draws group captions', () => {
    expect(lint({ scene: 'shapes', items: [{ shape: 'triangle', w: 10, legs: [3, 4] }] })).toContain('error:figure.shapes');
    expect(lint({ scene: 'shapes', items: [{ shape: 'triangle', w: 4, legs: [3, 6] }] })).toEqual([]);
    expect(lint({ scene: 'shapes', items: [{ shape: 'rect', w: 4, apex: 0.2 }] })).toContain('warning:figure.shape');
    expect(lint({ scene: 'scale', min: 0, max: 6, vertical: true, ends: ['0 m', '6 m'] })).toContain('warning:figure.scale');
    expect(lint({ scene: 'scale', min: 0, max: 6, ends: ['kalt', 'heiß'] })).toEqual([]);
    expect(say({ scene: 'dots', groups: [{ n: 6, icon: '🍪' }], caption: '6 : 0 Teller' })).toContain('6 : 0 Teller');
  });

  it('describes the new scenes without giving away what is asked', () => {
    expect(say({ scene: 'fractions', sep: '<', items: [{ parts: 3, shaded: 1 }, { parts: 4, shaded: 1, shape: 'bar' }] })).toBe('Bruchbilder: Kreis in 3 gleichen Teilen, 1 gefärbt < Streifen in 4 gleichen Teilen, 1 gefärbt.');
    expect(say({ scene: 'blocks', groups: [{ hundreds: 2, ones: 3 }] }, 'en')).toBe('Base-ten blocks: 2 hundreds, 3 ones.');
    // an angle's size is not read out from the rays: the picture asks for it
    const angles = say({ scene: 'angles', rays: [0, 180, 55], arcs: [{ from: 0, to: 2, label: '55°' }, { from: 2, to: 1, label: '?' }] });
    expect(angles).toContain('zwei davon bilden eine Gerade');
    expect(angles).not.toContain('125');
    expect(say({ scene: 'scale', min: 0, max: 20, jumps: [{ from: 8, to: 13, label: '+5' }] })).toContain('Sprünge: +5 von 8 nach 13');
    expect(say({ scene: 'shapes', items: [{ shape: 'polygon', sides: 6, labels: { angle: '?' } }] }, 'en')).toContain('regular hexagon');
    expect(say({ scene: 'tape', rows: [{ parts: [{ size: 1, n: 4 }], braces: [{ from: 0, to: 2, label: '¾' }] }] })).toContain('4 × ein Teil, Teile 1–3: ¾');
  });

  it('reads captions of tape, nodes, scale and code aloud and allows bytes as tables', () => {
    expect(say({ scene: 'tape', rows: [{ parts: [{ size: 1 }, { size: 3 }] }], caption: 'eine Pizza' })).toMatch(/eine Pizza$/);
    expect(say({ scene: 'scale', min: 0, max: 10, caption: 'Thermometer' })).toMatch(/Thermometer$/);
    expect(say({ scene: 'code', code: 'x = 1', caption: 'Python' })).toMatch(/Python$/);
    const byte = { scene: 'table', head: [128, 64, 32, 16, 8, 4, 2, 1], rows: [[0, 1, 0, 0, 1, 1, 0, 1]] };
    expect(lint(byte)).toEqual([]);
    expect(lint({ ...byte, head: ['Hunderttausender', 64, 32, 16, 8, 4, 2, 1] })).toContain('warning:visual.labels');
    expect(() => parse({ scene: 'table', rows: [Array.from({ length: 11 }, () => 1)] })).toThrow();
  });

  it('plots with **, sin and pi', () => {
    expect(plotValue('x**2 + 1', 3)).toBe(10);
    expect(plotValue('sin(x)', Math.PI / 2)).toBeCloseTo(1);
    expect(plotValue('cos(pi * x)', 1)).toBeCloseTo(-1);
  });

  it('knows common molecules and lays a tree out in layers', () => {
    const water = moleculeOf(parse({ scene: 'molecule', formula: 'H2O' }) as never)!;
    expect(water.atoms.map((a) => a.el).sort()).toEqual(['H', 'H', 'O']);
    expect(water.bonds).toHaveLength(2);
    const tree = parse({ scene: 'nodes', layout: 'tree', nodes: [{ id: 'r', label: 'R' }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }], edges: [{ from: 'r', to: 'a' }, { from: 'r', to: 'b' }, { from: 'a', to: 'c' }] });
    expect(nodeLayers(tree as never)).toEqual([['r'], ['a', 'b'], ['c']]);
  });

  it('lists the words a picture prints, not its settings or counts', () => {
    const labels = figureLabels(parse({ scene: 'tape', rows: [{ label: 'Anna', parts: [{ size: 12, text: 12, tone: 'a' }], total: '12 €' }] }));
    expect(labels).toEqual(['Anna', '12', '12 €']);
    expect(figureLabels(parse({ scene: 'dots', groups: [{ n: 5, icon: '🍎', label: 'Äpfel' }] }))).toEqual(['Äpfel']);
    expect(figureLabels(parse({ scene: 'table', rows: [[1, 2]] }))).toEqual([]);
  });
});

describe('figures on problems', () => {
  const step = (s: Record<string, unknown>): ProblemStep => ({ ...ProblemStepSchema.parse({ kind: 'problem', prompt: 'T', ...s }), id: 't/s1' }) as ProblemStep;

  it('follows the variant: numbers from the task appear in the picture', () => {
    const s = step({
      widget: 'numeric',
      prompt: 'Wie viel fehlt bis {{total}}?',
      variants: { params: { a: 'int[2,5]', total: 'int[8,12]' }, defaults: { a: 3, total: 8 } },
      visual: { widget: 'figure', params: { scene: 'tape', rows: [{ parts: [{ size: '{{a}}', text: '{{a}}' }, { size: '{{total - a}}', text: '?' }], total: '{{total}}' }] } },
      answer: { value: '{{total - a}}' },
    });
    for (const seed of [0, 7, 99]) {
      const rp = resolveProblem(s, seed);
      const p = parse(rp.visual!.params) as Extract<FigureParams, { scene: 'tape' }>;
      const a = Number(rp.vars.a);
      const total = Number(rp.vars.total);
      expect(p.rows[0].parts.map((x) => x.size)).toEqual([a, total - a]);
      expect(p.rows[0].total).toBe(total);
    }
  });

  const concept = (steps: string) => `
id: test.c
type: concept
title: Test
locale: de
license: CC-BY-SA-4.0
authors: [tester]
estimated_minutes: 3
steps:
${steps}
`;
  const issues = (yaml: string) => {
    const { course, issues } = compileContent([{ path: 'c.yaml', text: yaml }]);
    return [...issues, ...runEvals(course, { variantSamples: 4, fuzzRuns: 4 }).issues].map((i) => `${i.level}:${i.code}`);
  };

  it('accepts a figure that shows the situation', () => {
    const found = issues(concept(`  - kind: problem
    widget: numeric
    prompt: Wie viel fehlt?
    visual: { widget: figure, params: { scene: tape, rows: [{ parts: [{ size: 3, text: "3 €" }, { size: 5, text: "?" }], total: "8 €" }] } }
    answer: { value: 5 }
    hints: [Rechne 8 − 3.]`));
    expect(found.filter((c) => !c.startsWith('info') && c !== 'warning:ref.orphan')).toEqual([]);
  });

  it('warns when the figure prints the answer', () => {
    expect(issues(concept(`  - kind: problem
    widget: numeric
    prompt: Wie viel fehlt?
    visual: { widget: figure, params: { scene: tape, rows: [{ parts: [{ size: 3, text: "3 €" }, { size: 5, text: "5 €" }], total: "8 €" }] } }
    answer: { value: 5 }
    hints: [Rechne 8 − 3.]`))).toContain('warning:visual.spoiler');
    expect(issues(concept(`  - kind: problem
    widget: choice
    prompt: Was frisst der Fuchs?
    visual: { widget: figure, params: { scene: nodes, nodes: [{ id: a, label: Hase }, { id: b, label: Fuchs }] } }
    params: { options: [{ label: Hase, correct: true }, { label: Gras }] }
    hints: [Folge dem Pfeil.]`))).toContain('warning:visual.spoiler');
    // a number the task already names is no spoiler (cards A, K, 4, 7 – answer 4)
    expect(issues(concept(`  - kind: problem
    widget: numeric
    prompt: Du siehst A, K, 4 und 7. Wie viele Karten musst du umdrehen?
    visual: { widget: figure, params: { scene: cards, cards: [A, K, "4", "7"] } }
    answer: { value: 4 }
    hints: [Beide Richtungen.]`))).not.toContain('warning:visual.spoiler');
  });

  it('puts variant numbers into a plotted formula as JS numbers, also in German', () => {
    const step = ProblemStepSchema.parse({
      kind: 'problem',
      widget: 'numeric',
      prompt: 'Wie hoch ist die Kurve bei x = 2?',
      variants: { params: { k: 'choice[2.5]' }, defaults: { k: 2.5 } },
      visual: { widget: 'figure', params: { scene: 'plot', fns: [{ expr: '{{k}} * x', label: 'y = {{k}} · x' }] } },
      answer: { value: '{{2 * k}}' },
    });
    const rp = resolveProblem({ ...step, id: 't/p' } as never, 0, 'de');
    const curve = (rp.visual!.params as { fns: { expr: string; label: string }[] }).fns[0];
    expect(curve.expr).toBe('2.5 * x');
    expect(curve.label).toBe('y = 2,5 · x');
  });

  it('describes a bare circuit loop without a source', () => {
    const p = figureWidget.params.parse({ scene: 'circuit', source: 'none', parts: [{ parallel: [{ kind: 'resistor', label: 'R₁' }, { kind: 'resistor', label: 'R₂' }] }] });
    const text = figureWidget.describe(figureWidget.init(p, { locale: 'de', seed: 0 }), p, 'de');
    expect(text).not.toMatch(/Quelle|none/);
  });

  it('reads a shifted second row, negative bars and the captions of tables, plots and bars', () => {
    const say = (params: unknown) => {
      const p = figureWidget.params.parse(params);
      return figureWidget.describe(figureWidget.init(p, { locale: 'de', seed: 0 }), p, 'de');
    };
    expect(say({ scene: 'scale', min: 0, max: 100, unit: '°C', second: { factor: 1, offset: 273, unit: 'K' } })).toContain('von 273 bis 373 K');
    expect(say({ scene: 'bars', items: [{ label: '2023', value: -5, text: '−5 %' }, { label: '2024', value: 8 }], caption: 'Rendite pro Jahr' })).toMatch(/2023 −5 %.*Rendite pro Jahr/);
    expect(say({ scene: 'table', rows: [['1', '3']], caption: 'Immer +2' })).toMatch(/Immer \+2$/);
    expect(say({ scene: 'plot', x: [0, 4], y: [0, 4], caption: 'Gerade durch 0' })).toMatch(/Gerade durch 0$/);
  });

  it('reads clocks, stacked bars and layered beakers, and checks their layers', () => {
    const say = (params: unknown) => {
      const p = figureWidget.params.parse(params);
      return figureWidget.describe(figureWidget.init(p, { locale: 'de', seed: 0 }), p, 'de');
    };
    expect(say({ scene: 'clock', clocks: [{ h: 19, m: 45, label: 'Start' }, { h: 21, m: 5 }], sep: '?' })).toBe('Uhren: 19:45 (Start) → ? → 21:05.');
    expect(say({ scene: 'bars', unit: '€', items: [{ label: 'Rate 1', parts: [{ value: 10, label: 'Zinsen' }, { value: 90, label: 'Tilgung' }] }] })).toContain('Rate 1 100 € (Zinsen 10 € + Tilgung 90 €)');
    expect(say({ scene: 'beaker', vessels: [{ level: 0.8, layers: [{ level: 0.2, label: 'Saft' }, { level: 0.8, label: 'Wasser' }] }] })).toContain('in Schichten (Saft, Wasser)');
    expect(() => figureWidget.params.parse({ scene: 'bars', items: [{ label: 'leer' }] })).toThrow();
    const lint = (params: unknown) => (figureWidget.lint?.(figureWidget.params.parse(params) as never, {} as never, 'de') ?? []).map((i) => `${i.level}:${i.code}`);
    expect(lint({ scene: 'beaker', vessels: [{ level: 0.8, layers: [{ level: 0.6 }, { level: 0.3 }] }] })).toContain('error:figure.beaker');
    expect(lint({ scene: 'clock', clocks: [{ h: 7 }], sep: '+5 min' })).toContain('warning:figure.clock');
  });

  it('works out lens images and refraction, and reads them aloud', () => {
    expect(lensImage({ kind: 'converging', f: 10, object: 30 })).toEqual({ b: 15, m: -0.5 });
    expect(lensImage({ kind: 'converging', f: 10, object: 5 }).b).toBe(-10);
    expect(lensImage({ kind: 'diverging', f: 10, object: 10 }).b).toBe(-5);
    expect(lensImage({ kind: 'converging', f: 10, object: 10 }).b).toBe(Infinity);
    expect(rayPath({ angle: 30, n: [1, 1.5] }).out).toBeCloseTo(19.47, 1);
    expect(rayPath({ angle: 60, n: [1.5, 1] }).total).toBe(true);
    const say = (params: unknown) => {
      const p = figureWidget.params.parse(params);
      return figureWidget.describe(figureWidget.init(p, { locale: 'de', seed: 0 }), p, 'de');
    };
    expect(say({ scene: 'lens', f: 10, object: 30 })).toContain('Bild hinter der Linse, umgekehrt, verkleinert');
    expect(say({ scene: 'lens', f: 10, object: 5 })).toContain('Scheinbares Bild vor der Linse, aufrecht, vergrößert');
    expect(say({ scene: 'ray', angle: 50, n: [1, 1.33], media: ['Luft', 'Wasser'] })).toContain('zum Lot hin gebrochen');
    expect(say({ scene: 'ray', angle: 60, n: [1.5, 1] })).toContain('Totalreflexion');
    expect(say({ scene: 'motion', rows: [{ label: 'vorher', bodies: [{ label: '2 kg', v: 3, vLabel: '3 m/s' }, { label: '1 kg' }] }] })).toBe('Bewegung: vorher: 2 kg nach rechts (3 m/s), 1 kg in Ruhe.');
  });

  it('writes sums in columns, with carries, overflow and a decimal comma', () => {
    const sum = { scene: 'column', places: ['H', 'Z', 'E'], rows: [478, 365], carry: '11 ', result: '8?3', marked: [1] };
    expect(say(sum)).toBe('Schriftliche Addition: 478 + 365 = 8?3. Übertrag: 1, 1.');
    expect(say({ scene: 'column', op: '−', rows: [12.5, 4.75] }, 'en')).toBe('Written subtraction: 12.5 − 4.75.');
    expect(say({ scene: 'column', op: '−', rows: [12.5, 4.75] })).toBe('Schriftliche Subtraktion: 12,5 − 4,75.');
    expect(say({ scene: 'column', rows: ['00000101', '11111011'], result: '100000000', dropped: 1 })).toContain('Die vorderste Ziffer fällt weg.');
    expect(lint(sum)).toEqual([]);
    expect(lint({ ...sum, marked: [3] })).toContain('error:figure.column');
    expect(lint({ ...sum, places: ['T', 'H', 'Z', 'E'] })).toContain('error:figure.column');
    expect(lint({ scene: 'column', rows: [1, 1], result: '2', dropped: 1 })).toContain('error:figure.column');
    expect(() => parse({ scene: 'column', rows: ['12a!', 3] })).toThrow();
  });

  it('crosses out table cells and leaves rays unnamed', () => {
    expect(say({ scene: 'table', rows: [[1, 2, 3, 4]], struck: [[0, 0], [0, 3]] })).toContain('Durchgestrichen: 1, 4.');
    expect(say({ scene: 'angles', rays: [0, 70, 160], names: [null, 'Spiegel', null], arcs: [{ from: 0, to: 1, label: 'α' }] })).not.toContain('zwischen');
    expect(say({ scene: 'shapes', caption: 'gleiches Volumen', items: [{ shape: 'cube', w: 2 }] })).toContain('gleiches Volumen');
    expect(say({ scene: 'table', rows: [[-128, 64]] })).toContain('\u2212128');
  });

  it('checks the figures of variant problems too', () => {
    expect(issues(concept(`  - kind: problem
    widget: numeric
    prompt: Wie viele Punkte sind es, wenn {{a}} dazukommen?
    variants: { params: { a: "int[2,9]" }, defaults: { a: 3 } }
    visual: { widget: figure, params: { scene: dots, rows: 2, cols: 3, marked: "{{a + 20}}" } }
    answer: { value: "{{6 + a}}" }
    hints: [Zähle weiter.]`))).toContain('error:figure.dots');
  });
});
