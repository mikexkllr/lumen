import { z } from 'zod';
import { checkSyntax, evaluate, formatNumber } from '../expr.ts';
import { t, type LintIssue, type WidgetDefinition } from './types.ts';

/**
 * "Bild zur Aufgabe" – a picture drawn from a few numbers and labels. A display widget:
 * it goes into the `visual` of a problem or an explain screen and shows what the text talks
 * about (the three pizzas, the circuit, the bar model) instead of leaving it to the imagination.
 *
 *   visual:
 *     widget: figure
 *     params: { scene: shapes, items: [{ shape: circle, w: 30, labels: { dia: 30 cm } }] }
 *
 * Every scene is a strict schema, so a typo fails `lumen check`. Numbers and labels may be
 * templates of the problem's variants ("{{r}} m"); a label that is a bare number is formatted
 * for the locale. A figure shows the situation – never the answer.
 */

export const FIGURE_TONES = ['accent', 'a', 'b', 'c', 'd', 'e', 'ok', 'bad', 'warn', 'muted'] as const;
export type FigureTone = (typeof FIGURE_TONES)[number];
const Tone = z.enum(FIGURE_TONES);

/** A label: text, or a number that is formatted for the locale (so a bare "{{r}}" works). */
const Label = z.union([z.string().min(1).max(64), z.number()]);
const LongLabel = z.union([z.string().min(1).max(140), z.number()]);
export type FigureLabel = z.infer<typeof Label>;
const Icon = z.string().min(1).max(16);

const Tape = z
  .object({
    scene: z.literal('tape'),
    rows: z
      .array(
        z
          .object({
            label: Label.optional(),
            /** `n` repeats a part (b equal parts: `n: "{{b}}"`); at most 24 parts are drawn in a row. */
            parts: z.array(z.object({ size: z.number().positive(), text: Label.optional(), tone: Tone.optional(), n: z.number().int().min(1).max(24).default(1) }).strict()).min(1).max(12),
            /** Text on a brace that spans the whole row ("24 €", "?"). */
            total: Label.optional(),
            /** Braces under some of the parts, counted as drawn from 0 ("3 of the 5 parts"). */
            braces: z.array(z.object({ from: z.number().int().min(0), to: z.number().int().min(0), label: Label }).strict()).max(2).default([]),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    /** true: every row is as wide as the card, whatever its sizes add up to (equal wholes). */
    stretch: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

const Dots = z
  .object({
    scene: z.literal('dots'),
    /** Either groups of things … */
    groups: z.array(z.object({ n: z.number().int().min(0).max(60), icon: Icon.optional(), tone: Tone.optional(), label: Label.optional() }).strict()).min(1).max(6).optional(),
    /** … or one array of rows × cols, the first `marked` of them highlighted. */
    rows: z.number().int().min(1).max(12).optional(),
    cols: z.number().int().min(1).max(12).optional(),
    marked: z.number().int().min(0).max(144).optional(),
    icon: Icon.optional(),
    shape: z.enum(['dot', 'square']).default('dot'),
    caption: Label.optional(),
  })
  .strict();

const Pie = z
  .object({
    scene: z.literal('pie'),
    slices: z.array(z.object({ value: z.number().min(0), label: Label.optional(), tone: Tone.optional() }).strict()).min(1).max(8),
    ring: z.boolean().default(false),
    /** Text in the middle of a ring. */
    center: Label.optional(),
  })
  .strict();

export const FIGURE_SHAPES = ['circle', 'square', 'rect', 'triangle', 'rtriangle', 'parallelogram', 'trapezoid', 'polygon', 'lshape', 'cube', 'cuboid', 'cylinder', 'sphere', 'cone', 'pyramid'] as const;
const Shapes = z
  .object({
    scene: z.literal('shapes'),
    items: z
      .array(
        z
          .object({
            shape: z.enum(FIGURE_SHAPES),
            /** Width (a circle's diameter) and height in the units of the task – only their ratio is drawn. */
            w: z.number().positive().default(1),
            h: z.number().positive().optional(),
            /** How many copies stand side by side (two pizzas). */
            n: z.number().int().min(1).max(6).default(1),
            tone: Tone.optional(),
            caption: Label.optional(),
            /** polygon: number of corners of the regular polygon. */
            sides: z.number().int().min(3).max(12).optional(),
            /** lshape: width and height of the corner cut away at the top right, in the task's units. */
            cut: z.tuple([z.number().positive(), z.number().positive()]).optional(),
            /** triangle: lengths of the left and the right side (the base is `w`) – drawn true to scale, also obtuse. */
            legs: z.tuple([z.number().positive(), z.number().positive()]).optional(),
            /** triangle: where the top corner stands over the base, 0 = above the left end, 1 = above the right end (default ½). */
            apex: z.number().min(-1).max(2).optional(),
            /** polygon: a label at every corner, from the bottom left one clockwise ("" leaves a corner bare). */
            corners: z.array(Label).max(12).optional(),
            /**
             * angle: bottom left (triangle, polygon), at the acute bottom corner (rtriangle);
             * angle2: bottom right (triangle), top (rtriangle); angle3: top (triangle);
             * diag: diagonal of a rectangle or square, space diagonal of a cube or cuboid;
             * ext: exterior angle of a triangle at the bottom right (the base drawn on).
             */
            labels: z
              .object({ w: Label, h: Label, d: Label, r: Label, dia: Label, hyp: Label, a: Label, b: Label, angle: Label, angle2: Label, angle3: Label, diag: Label, ext: Label, center: Label })
              .partial()
              .strict()
              .default({}),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    /** true: all items share one scale (compare sizes); fit: each is drawn as large as it fits. */
    scale: z.enum(['true', 'fit']).default('true'),
    /** One line under all the shapes (»gleiches Volumen«). */
    caption: Label.optional(),
  })
  .strict();

/** A table cell may be empty: the corner of a two-way table, a blank to fill in. */
const Cell = z.union([z.string().max(40), z.number()]);

const Table = z
  .object({
    scene: z.literal('table'),
    head: z.array(Cell).min(1).max(10).optional(),
    rows: z.array(z.array(Cell).min(1).max(10)).min(1).max(10),
    /** Highlighted cells as [row, column], counted from 0 (the head does not count). */
    marked: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(30).default([]),
    /** Crossed-out cells as [row, column] (the multiples in a sieve). */
    struck: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(60).default([]),
    markedRows: z.array(z.number().int().min(0)).max(10).default([]),
    markedCols: z.array(z.number().int().min(0)).max(10).default([]),
    /** The first column names the rows. */
    rowHead: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

const Cells = z
  .object({
    scene: z.literal('cells'),
    items: z.array(Label).min(1).max(16),
    /** Show positions under the cells: true counts from 0, a number from there. */
    index: z.union([z.boolean(), z.number().int()]).default(false),
    marked: z.array(z.number().int().min(0)).max(16).default([]),
    dim: z.array(z.number().int().min(0)).max(16).default([]),
    pointers: z.array(z.object({ at: z.number().int().min(0), label: Label }).strict()).max(3).default([]),
    /** row: side by side; stack: on top of each other, the last item on top. */
    layout: z.enum(['row', 'stack']).default('row'),
    caption: Label.optional(),
  })
  .strict();

const Nodes = z
  .object({
    scene: z.literal('nodes'),
    /** flow: a chain; tree: layers from the roots down; cycle: around a circle; graph: placed by x/y (0–100). */
    layout: z.enum(['flow', 'tree', 'cycle', 'graph']).default('flow'),
    nodes: z
      .array(z.object({ id: z.string().min(1).max(24), label: Label, sub: Label.optional(), icon: Icon.optional(), tone: Tone.optional(), x: z.number().min(0).max(100).optional(), y: z.number().min(0).max(100).optional() }).strict())
      .min(2)
      .max(14),
    /** Without edges a flow or cycle connects its nodes in order. */
    /** An edge's own `directed` overrides the figure's: a causal arrow next to a plain link. */
    edges: z.array(z.object({ from: z.string(), to: z.string(), label: Label.optional(), dashed: z.boolean().optional(), tone: Tone.optional(), directed: z.boolean().optional() }).strict()).max(24).default([]),
    directed: z.boolean().optional(),
    caption: Label.optional(),
  })
  .strict();

/** A pendulum: string, bob and swing; optional ghost positions at both turning points and a height mark. */
const Pendulum = z
  .object({
    scene: z.literal('pendulum'),
    /** Largest swing to each side in degrees. */
    angle: z.number().min(5).max(70).default(30),
    /** Where the bob is drawn: at the left turning point, in the middle (lowest point) or at the right. */
    at: z.enum(['left', 'middle', 'right']).default('right'),
    /** Faint copies at the other positions, so the whole swing is visible. */
    ghosts: z.boolean().default(true),
    length: Label.optional(),
    /** Height difference between the lowest point and a turning point. */
    height: Label.optional(),
    /** Words at the three positions: { left, middle, right } (e.g. "Lageenergie", "Bewegungsenergie"). */
    labels: z.object({ left: Label, middle: Label, right: Label }).partial().strict().default({}),
    icon: z.string().max(8).optional(),
    caption: Label.optional(),
  })
  .strict();

/** Circular motion: a body on a circle around a centre, with velocity and centripetal force arrows. */
const Orbit = z
  .object({
    scene: z.literal('orbit'),
    center: z.object({ icon: z.string().max(8).optional(), label: Label.optional() }).strict().default({}),
    body: z.object({ icon: z.string().max(8).optional(), label: Label.optional() }).strict().default({}),
    /** Position of the body on the circle in degrees, counted counter-clockwise from the right. */
    angle: z.number().default(45),
    /** Arrow along the path (tangent) and arrow towards the centre. */
    velocity: Label.optional(),
    force: Label.optional(),
    radius: Label.optional(),
    /** Direction of travel. */
    clockwise: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

/** A thin lens with object, image and the three principal rays; distances in the task's units (cm). */
const Lens = z
  .object({
    scene: z.literal('lens'),
    kind: z.enum(['converging', 'diverging']).default('converging'),
    /** Focal length (positive; a diverging lens is drawn with its focal points on both sides all the same). */
    f: z.number().positive().max(1000),
    /** Object distance g in front of the lens. */
    object: z.number().positive().max(1000),
    /** Draw the image the lens makes (real: solid and upside down, virtual: dashed and upright). */
    image: z.boolean().default(true),
    rays: z.boolean().default(true),
    labels: z.object({ f: Label, object: Label, image: Label, g: Label, b: Label }).partial().strict().default({}),
    caption: Label.optional(),
  })
  .strict();

/** A light ray meeting a surface: reflection at a mirror or refraction into a second medium, with angles to the normal. */
const Ray = z
  .object({
    scene: z.literal('ray'),
    kind: z.enum(['reflect', 'refract']).default('refract'),
    /** Angle of incidence to the normal, in degrees. */
    angle: z.number().min(0).max(85),
    /** Angle of refraction; without it, it follows from `n` (Snell), else 0.75 of the angle of incidence. */
    out: z.number().min(0).max(89).optional(),
    /** Refractive indices above and below; past the critical angle the ray is reflected completely. */
    n: z.tuple([z.number().min(1).max(4), z.number().min(1).max(4)]).optional(),
    /** Names of the two media (above, below), e.g. Luft, Wasser. */
    media: z.tuple([Label, Label]).optional(),
    labels: z.object({ in: Label, out: Label, reflected: Label }).partial().strict().default({}),
    /** Also draw the weak reflected ray of a refraction. */
    reflected: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

/** Bodies on a track with velocity arrows, row by row: before and after a collision, a recoil, a push. */
const Motion = z
  .object({
    scene: z.literal('motion'),
    rows: z
      .array(
        z
          .object({
            label: Label.optional(),
            bodies: z
              .array(
                z
                  .object({
                    label: Label.optional(),
                    icon: z.string().max(8).optional(),
                    tone: Tone.optional(),
                    /** Velocity: sign gives the direction (+ right), size the arrow length relative to the others. */
                    v: z.number().default(0),
                    vLabel: Label.optional(),
                  })
                  .strict(),
              )
              .min(1)
              .max(3),
            /** The bodies touch (stuck together or just before a push). */
            joined: z.boolean().default(false),
            /** A compressed spring between the first two bodies. */
            spring: z.boolean().default(false),
            wall: z.enum(['left', 'right']).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(3),
    caption: Label.optional(),
  })
  .strict();

/** Analog clocks (with an optional digital readout): reading the time, time spans between two clocks. */
const Clock = z
  .object({
    scene: z.literal('clock'),
    clocks: z.array(z.object({ h: z.number().int().min(0).max(23), m: z.number().int().min(0).max(59).default(0), label: Label.optional(), digital: z.boolean().optional(), tone: Tone.optional() }).strict()).min(1).max(3),
    /** Text on the arrow between two clocks: "+ 1 h 25 min", "?". */
    sep: z.string().max(16).optional(),
    caption: Label.optional(),
  })
  .strict();

const Int0 = z.number().int().min(0);

export const GATE_KINDS = ['and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor'] as const;
export type GateKind = (typeof GATE_KINDS)[number];
export const GATE_NAMES: Record<GateKind, [string, string]> = {
  and: ['UND', 'AND'],
  or: ['ODER', 'OR'],
  not: ['NICHT', 'NOT'],
  nand: ['NAND', 'NAND'],
  nor: ['NOR', 'NOR'],
  xor: ['XOR', 'XOR'],
  xnor: ['XNOR', 'XNOR'],
};
const Bit = z.union([z.literal(0), z.literal(1)]);
const WireId = z.string().min(1).max(16);
/**
 * A logic circuit: inputs on the left, gates in columns by depth, outputs on the right. With values on all inputs
 * every wire shows its 0 or 1 (1 in the course colour); `ask` hides a gate's value and all that follows from it.
 * A gate fed by a later gate is feedback (an RS flip-flop: two NOR gates crossed).
 */
const Gates = z
  .object({
    scene: z.literal('gates'),
    inputs: z.array(z.object({ id: WireId, label: Label, value: Bit.optional() }).strict()).min(1).max(4),
    gates: z.array(z.object({ id: WireId, kind: z.enum(GATE_KINDS), in: z.array(WireId).min(1).max(3), label: Label.optional(), value: Bit.optional(), tone: Tone.optional() }).strict()).min(1).max(6),
    outputs: z.array(z.object({ from: WireId, label: Label }).strict()).min(1).max(3),
    /** The kind's name under each gate (UND, ODER …); false when a task asks which gate it is. */
    names: z.boolean().default(true),
    ask: z.array(WireId).max(6).default([]),
    caption: Label.optional(),
  })
  .strict();

/** The value on every wire of a gate circuit (input and gate ids), as far as the inputs decide it. */
export function gateValues(p: FigureOf<'gates'>): Map<string, 0 | 1> {
  const v = new Map<string, 0 | 1>();
  for (const i of p.inputs) if (i.value !== undefined) v.set(i.id, i.value);
  for (const g of p.gates) if (g.value !== undefined) v.set(g.id, g.value);
  for (let pass = 0; pass <= p.gates.length; pass++) {
    for (const g of p.gates) {
      if (v.has(g.id) || !g.in.every((x) => v.has(x))) continue;
      const xs = g.in.map((x) => v.get(x)!);
      const ones = xs.filter((x) => x === 1).length;
      const r = { and: ones === xs.length, or: ones > 0, not: xs[0] === 0, nand: ones !== xs.length, nor: ones === 0, xor: ones % 2 === 1, xnor: ones % 2 === 0 }[g.kind];
      v.set(g.id, r ? 1 : 0);
    }
  }
  return v;
}

/** The values a gate figure shows: none past an asked gate. */
export function gateShown(p: FigureOf<'gates'>): Map<string, 0 | 1> {
  const v = gateValues(p);
  const hidden = new Set(p.ask);
  for (let pass = 0; pass <= p.gates.length; pass++) for (const g of p.gates) if (g.in.some((x) => hidden.has(x))) hidden.add(g.id);
  for (const id of hidden) v.delete(id);
  return v;
}

export const OPAMP_PARTS = ['r1', 'r2', 'r3', 'r4', 'uin', 'uin2', 'uout'] as const;
/** Op-amp circuits drawn as in a textbook; `labels` rename parts ("10 kΩ", "U₊"). */
const Opamp = z
  .object({
    scene: z.literal('opamp'),
    kind: z.enum(['inverting', 'noninverting', 'follower', 'comparator', 'differential']),
    labels: z.partialRecord(z.enum(OPAMP_PARTS), Label).default({}),
    caption: Label.optional(),
  })
  .strict();

/** The parts each op-amp circuit has (uin is U₊ / U₁, uin2 is U₋ / U₂). */
export const OPAMP_PARTS_OF: Record<FigureOf<'opamp'>['kind'], readonly (typeof OPAMP_PARTS)[number][]> = {
  inverting: ['r1', 'r2', 'uin', 'uout'],
  noninverting: ['r1', 'r2', 'uin', 'uout'],
  follower: ['uin', 'uout'],
  comparator: ['uin', 'uin2', 'uout'],
  differential: ['r1', 'r2', 'r3', 'r4', 'uin', 'uin2', 'uout'],
};

export const TRANSISTOR_PARTS = ['b', 'c', 'e', 'g', 'd', 's', 'rb', 'load', 'vcc', 'vin', 'vout'] as const;
export const TRANSISTOR_PARTS_OF: Record<FigureOf<'transistor'>['kind'], readonly (typeof TRANSISTOR_PARTS)[number][]> = {
  npn: ['b', 'c', 'e'],
  pnp: ['b', 'c', 'e'],
  nmos: ['g', 'd', 's'],
  pmos: ['g', 'd', 's'],
  switch: ['rb', 'load', 'vcc', 'vin'],
  cmos: ['vin', 'vout', 'vcc'],
};
/**
 * A transistor: the symbol with its terminals named (npn, pnp, nmos, pmos), an npn switching a lamp (`switch`, `on`
 * lights it and draws the two currents), or a CMOS inverter (`input: 0|1` shows which half conducts).
 */
const Transistor = z
  .object({
    scene: z.literal('transistor'),
    kind: z.enum(['npn', 'pnp', 'nmos', 'pmos', 'switch', 'cmos']),
    labels: z.partialRecord(z.enum(TRANSISTOR_PARTS), Label).default({}),
    on: z.boolean().optional(),
    input: Bit.optional(),
    caption: Label.optional(),
  })
  .strict();

/** The parts a cell picture can point at, per kind of cell. */
export const CELL_PARTS = {
  animal: ['membrane', 'cytoplasm', 'nucleus', 'mitochondrion', 'ribosome', 'er', 'golgi'],
  plant: ['wall', 'membrane', 'cytoplasm', 'nucleus', 'vacuole', 'chloroplast', 'mitochondrion', 'ribosome', 'er'],
  bacterium: ['wall', 'membrane', 'cytoplasm', 'dna', 'plasmid', 'ribosome', 'flagellum'],
} as const;
export type CellPart = (typeof CELL_PARTS)[keyof typeof CELL_PARTS][number];
const ALL_CELL_PARTS = [...new Set(Object.values(CELL_PARTS).flat())] as [CellPart, ...CellPart[]];
export const CELL_PART_NAMES: Record<CellPart, [string, string]> = {
  wall: ['Zellwand', 'cell wall'],
  membrane: ['Zellmembran', 'cell membrane'],
  cytoplasm: ['Zellplasma', 'cytoplasm'],
  nucleus: ['Zellkern', 'nucleus'],
  vacuole: ['Vakuole', 'vacuole'],
  chloroplast: ['Chloroplast', 'chloroplast'],
  mitochondrion: ['Mitochondrium', 'mitochondrion'],
  ribosome: ['Ribosomen', 'ribosomes'],
  er: ['endoplasmatisches Retikulum', 'endoplasmic reticulum'],
  golgi: ['Golgi-Apparat', 'Golgi apparatus'],
  dna: ['Erbgut (DNA-Ring)', 'genetic material (DNA loop)'],
  plasmid: ['Plasmid', 'plasmid'],
  flagellum: ['Geißel', 'flagellum'],
};

/** A cell as in the textbook: an animal, plant or bacterial cell with labelled parts. */
const Cell_ = z
  .object({
    scene: z.literal('cell'),
    kind: z.enum(['animal', 'plant', 'bacterium']),
    /** Words at the parts, joined to them by a line; ? asks for a part's name. */
    labels: z.partialRecord(z.enum(ALL_CELL_PARTS), Label).default({}),
    /** One part ringed in the accent colour (»Wie heißt dieser Teil?«). */
    marked: z.enum(ALL_CELL_PARTS).optional(),
    caption: Label.optional(),
  })
  .strict();

/** Digits of a written sum: a number, or a string of digits (hex letters, a decimal point, ? for a blank, spaces to align). */
const Digits = z.union([z.number().nonnegative(), z.string().min(1).max(14).regex(/^[0-9A-Fa-f?.,\s]+$/)]);

/** Written addition or subtraction in columns: numbers one under the other, carries on top, the result under a line. */
const Column = z
  .object({
    scene: z.literal('column'),
    op: z.enum(['+', '−']).default('+'),
    rows: z.array(Digits).min(2).max(4),
    /** The result under the line; ? marks a digit to find (8?3). */
    result: Digits.optional(),
    /** Carries, aligned to the right like the digits: "11 " puts a 1 over the hundreds and the tens. */
    carry: z.string().max(14).regex(/^[0-9\s·]*$/).optional(),
    /** Column heads, aligned to the right: H, Z, E or 8, 4, 2, 1. */
    places: z.array(Label).max(14).optional(),
    /** Highlighted columns, counted from the right: 0 = ones. */
    marked: z.array(Int0).max(14).default([]),
    /** How many leading digits of the result fall out of the register (overflow) – drawn struck out. */
    dropped: Int0.max(4).default(0),
    caption: Label.optional(),
  })
  .strict();

/** The digits of one row of a written sum as the learner reads them (decimal comma in German). */
export function columnDigits(v: string | number, locale: string): string {
  return typeof v === 'number' ? (locale.startsWith('de') ? String(v).replace('.', ',') : String(v)) : v;
}

const Dice = z.object({ scene: z.literal('dice'), values: z.array(z.number().int().min(1).max(6)).min(1).max(6), tone: Tone.optional(), caption: Label.optional() }).strict();
const Coins = z.object({ scene: z.literal('coins'), faces: z.array(z.string().min(1).max(3)).min(1).max(10), caption: Label.optional() }).strict();
const Urn = z
  .object({ scene: z.literal('urn'), balls: z.array(z.object({ n: z.number().int().min(0).max(30), tone: Tone, label: Label.optional() }).strict()).min(1).max(5), caption: Label.optional() })
  .strict();
const Cards = z.object({ scene: z.literal('cards'), cards: z.array(z.string().min(1).max(4)).min(1).max(7), caption: Label.optional() }).strict();

const Scale = z
  .object({
    scene: z.literal('scale'),
    min: z.number(),
    max: z.number(),
    /** Distance between ticks; without it about ten ticks are drawn. */
    step: z.number().positive().optional(),
    /** `dot` draws the mark as a point on the line: `closed` (belongs to it) or `open` (does not) – interval ends. */
    marks: z.array(z.object({ at: z.number(), label: Label.optional(), tone: Tone.optional(), dot: z.enum(['open', 'closed']).optional() }).strict()).max(6).default([]),
    ranges: z.array(z.object({ from: z.number(), to: z.number(), label: Label.optional(), tone: Tone.optional() }).strict()).max(5).default([]),
    unit: z.string().max(12).optional(),
    /** Words at the two ends instead of numbers ("sauer", "basisch"). */
    ends: z.tuple([Label, Label]).optional(),
    /** Hops along the line (+5, −3, counting in steps), drawn as arcs from `from` to `to`. */
    /** Hops along the line; `side: below` draws a second rhythm under the numbers (every 4 and every 6 minutes). */
    jumps: z.array(z.object({ from: z.number(), to: z.number(), label: Label.optional(), tone: Tone.optional(), side: z.enum(['above', 'below']).default('above') }).strict()).max(16).default([]),
    /** Which ticks carry numbers: auto, none (an empty line to place things on), ends, pow10 (tick n reads 10ⁿ). */
    numbers: z.enum(['auto', 'none', 'ends', 'pow10']).default('auto'),
    /** Short unnumbered ticks between two ticks, like the millimetres of a ruler (10) or quarter hours (4). */
    minor: z.number().int().min(2).max(10).optional(),
    /** Tick numbers as fractions with this denominator (2: halves, 8: eighths). */
    denominator: z.number().int().min(2).max(24).optional(),
    /** A second row of numbers under the first: a double number line (% over €, hours over km); value · factor + offset (°C → K: factor 1, offset 273). */
    second: z.object({ factor: z.number(), offset: z.number().default(0), unit: z.string().max(12).optional() }).strict().optional(),
    /** Upright, the larger values on top: thermometer, depth, altitude. */
    vertical: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

const Forces = z
  .object({
    scene: z.literal('forces'),
    body: Label.optional(),
    shape: z.enum(['box', 'ball']).default('box'),
    arrows: z
      .array(z.object({ dir: z.union([z.enum(['up', 'down', 'left', 'right']), z.number()]), label: Label, size: z.number().positive().max(3).default(1), tone: Tone.optional() }).strict())
      .min(1)
      .max(6),
    ground: z.boolean().default(false),
    /** Slope of the ground in degrees (an inclined plane). */
    incline: z.number().min(0).max(60).optional(),
  })
  .strict();

export const CIRCUIT_PARTS = ['resistor', 'lamp', 'switch', 'open-switch', 'led', 'capacitor', 'ammeter', 'voltmeter', 'motor', 'coil', 'fuse', 'diode', 'diode-reverse'] as const;
const CircuitPart = z.object({ kind: z.enum(CIRCUIT_PARTS), label: Label.optional() }).strict();
const Circuit = z
  .object({
    scene: z.literal('circuit'),
    /** Label of the source ("9 V"); source: none draws a bare loop. */
    source: Label.optional(),
    /** An alternating source (a circle with ~, the mains) instead of a battery. */
    ac: z.boolean().default(false),
    /** Parts in series along the loop; { parallel: [...] } is a block of branches. */
    parts: z.array(z.union([CircuitPart, z.object({ parallel: z.array(CircuitPart).min(2).max(3) }).strict()])).min(1).max(4),
  })
  .strict();

const Atom = z
  .object({ scene: z.literal('atom'), symbol: z.string().min(1).max(3), shells: z.array(z.number().int().min(0).max(32)).min(1).max(6), nucleus: Label.optional(), charge: z.string().max(3).optional(), caption: Label.optional() })
  .strict();

/** Ready-made molecules; x/y in bond lengths. */
export const MOLECULES: Record<string, { atoms: { el: string; x: number; y: number; charge?: string }[]; bonds: [number, number, number][] }> = {
  H2: { atoms: [{ el: 'H', x: -0.5, y: 0 }, { el: 'H', x: 0.5, y: 0 }], bonds: [[0, 1, 1]] },
  O2: { atoms: [{ el: 'O', x: -0.6, y: 0 }, { el: 'O', x: 0.6, y: 0 }], bonds: [[0, 1, 2]] },
  N2: { atoms: [{ el: 'N', x: -0.6, y: 0 }, { el: 'N', x: 0.6, y: 0 }], bonds: [[0, 1, 3]] },
  Cl2: { atoms: [{ el: 'Cl', x: -0.65, y: 0 }, { el: 'Cl', x: 0.65, y: 0 }], bonds: [[0, 1, 1]] },
  HCl: { atoms: [{ el: 'H', x: -0.6, y: 0 }, { el: 'Cl', x: 0.6, y: 0 }], bonds: [[0, 1, 1]] },
  HF: { atoms: [{ el: 'H', x: -0.55, y: 0 }, { el: 'F', x: 0.55, y: 0 }], bonds: [[0, 1, 1]] },
  CO: { atoms: [{ el: 'C', x: -0.6, y: 0 }, { el: 'O', x: 0.6, y: 0 }], bonds: [[0, 1, 3]] },
  NaCl: { atoms: [{ el: 'Na', x: -0.75, y: 0, charge: '+' }, { el: 'Cl', x: 0.75, y: 0, charge: '−' }], bonds: [] },
  H2O: { atoms: [{ el: 'O', x: 0, y: -0.25 }, { el: 'H', x: -0.82, y: 0.45 }, { el: 'H', x: 0.82, y: 0.45 }], bonds: [[0, 1, 1], [0, 2, 1]] },
  H2S: { atoms: [{ el: 'S', x: 0, y: -0.25 }, { el: 'H', x: -0.85, y: 0.5 }, { el: 'H', x: 0.85, y: 0.5 }], bonds: [[0, 1, 1], [0, 2, 1]] },
  CO2: { atoms: [{ el: 'O', x: -1.25, y: 0 }, { el: 'C', x: 0, y: 0 }, { el: 'O', x: 1.25, y: 0 }], bonds: [[0, 1, 2], [1, 2, 2]] },
  SO2: { atoms: [{ el: 'O', x: -1.05, y: 0.45 }, { el: 'S', x: 0, y: -0.2 }, { el: 'O', x: 1.05, y: 0.45 }], bonds: [[0, 1, 2], [1, 2, 2]] },
  O3: { atoms: [{ el: 'O', x: -1.05, y: 0.45 }, { el: 'O', x: 0, y: -0.2 }, { el: 'O', x: 1.05, y: 0.45 }], bonds: [[0, 1, 2], [1, 2, 1]] },
  NH3: { atoms: [{ el: 'N', x: 0, y: -0.35 }, { el: 'H', x: -0.95, y: 0.4 }, { el: 'H', x: 0, y: 0.75 }, { el: 'H', x: 0.95, y: 0.4 }], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] },
  CH4: { atoms: [{ el: 'C', x: 0, y: 0 }, { el: 'H', x: 0, y: -1 }, { el: 'H', x: 1, y: 0 }, { el: 'H', x: 0, y: 1 }, { el: 'H', x: -1, y: 0 }], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
  H2O2: { atoms: [{ el: 'O', x: -0.6, y: 0 }, { el: 'O', x: 0.6, y: 0 }, { el: 'H', x: -1.2, y: 0.8 }, { el: 'H', x: 1.2, y: -0.8 }], bonds: [[0, 1, 1], [0, 2, 1], [1, 3, 1]] },
  C2H6: { atoms: [{ el: 'C', x: -0.6, y: 0 }, { el: 'C', x: 0.6, y: 0 }, { el: 'H', x: -0.6, y: -1 }, { el: 'H', x: -1.6, y: 0 }, { el: 'H', x: -0.6, y: 1 }, { el: 'H', x: 0.6, y: -1 }, { el: 'H', x: 1.6, y: 0 }, { el: 'H', x: 0.6, y: 1 }], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]] },
  C2H4: { atoms: [{ el: 'C', x: -0.65, y: 0 }, { el: 'C', x: 0.65, y: 0 }, { el: 'H', x: -1.25, y: -0.85 }, { el: 'H', x: -1.25, y: 0.85 }, { el: 'H', x: 1.25, y: -0.85 }, { el: 'H', x: 1.25, y: 0.85 }], bonds: [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]] },
  C2H2: { atoms: [{ el: 'H', x: -1.75, y: 0 }, { el: 'C', x: -0.65, y: 0 }, { el: 'C', x: 0.65, y: 0 }, { el: 'H', x: 1.75, y: 0 }], bonds: [[0, 1, 1], [1, 2, 3], [2, 3, 1]] },
  CH3OH: { atoms: [{ el: 'C', x: -0.6, y: 0 }, { el: 'O', x: 0.6, y: 0 }, { el: 'H', x: -0.6, y: -1 }, { el: 'H', x: -1.6, y: 0 }, { el: 'H', x: -0.6, y: 1 }, { el: 'H', x: 1.3, y: 0.75 }], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1]] },
  C2H5OH: { atoms: [{ el: 'C', x: -1.2, y: 0 }, { el: 'C', x: 0, y: 0 }, { el: 'O', x: 1.2, y: 0 }, { el: 'H', x: -1.2, y: -1 }, { el: 'H', x: -2.2, y: 0 }, { el: 'H', x: -1.2, y: 1 }, { el: 'H', x: 0, y: -1 }, { el: 'H', x: 0, y: 1 }, { el: 'H', x: 1.9, y: 0.75 }], bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1]] },
};
export const MOLECULE_NAMES = Object.keys(MOLECULES);

const Molecule = z
  .object({
    scene: z.literal('molecule'),
    /** A ready-made molecule (see MOLECULES) … */
    formula: z.string().max(12).optional(),
    /** … or your own: atoms at x/y (in bond lengths) and bonds [i, j, order]. */
    atoms: z.array(z.object({ el: z.string().min(1).max(3), x: z.number(), y: z.number(), charge: z.string().max(3).optional() }).strict()).min(1).max(16).optional(),
    bonds: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0), z.number().int().min(1).max(3)])).max(24).optional(),
    caption: Label.optional(),
  })
  .strict();

const Beaker = z
  .object({
    scene: z.literal('beaker'),
    vessels: z
      .array(
        z
          .object({
            /** Fill level from 0 (empty) to 1 (full). */
            level: z.number().min(0).max(1),
            label: Label.optional(),
            tone: Tone.optional(),
            /** Dissolved particles drawn in the liquid. */
            particles: z.array(z.object({ n: z.number().int().min(0).max(40), tone: Tone }).strict()).max(3).default([]),
            /** Liquids in layers from the bottom, each up to its own `level` (juice under water, oil on water). */
            layers: z.array(z.object({ level: z.number().min(0).max(1), tone: Tone.optional(), label: Label.optional() }).strict()).max(3).default([]),
            caption: Label.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict();

const Pt = z.tuple([z.number(), z.number()]);
const Plot = z
  .object({
    scene: z.literal('plot'),
    x: Pt,
    y: Pt,
    xLabel: Label.optional(),
    yLabel: Label.optional(),
    /** Curves y = expr(x); the expression language of the predicates plus sin, cos, tan, pi. */
    fns: z.array(z.object({ expr: z.string().min(1), label: Label.optional(), tone: Tone.optional(), dashed: z.boolean().optional() }).strict()).max(4).default([]),
    points: z.array(z.object({ x: z.number(), y: z.number(), label: Label.optional(), tone: Tone.optional() }).strict()).max(40).default([]),
    lines: z.array(z.object({ from: Pt, to: Pt, label: Label.optional(), tone: Tone.optional(), arrow: z.boolean().optional(), dashed: z.boolean().optional() }).strict()).max(12).default([]),
    /** Shaded area under a curve between two x values. */
    areas: z.array(z.object({ expr: z.string().min(1), from: z.number(), to: z.number(), tone: Tone.optional() }).strict()).max(3).default([]),
    /** Rings around a point (the k nearest neighbours, a cluster), radius in x units. */
    circles: z.array(z.object({ x: z.number(), y: z.number(), r: z.number().positive(), label: Label.optional(), tone: Tone.optional(), dashed: z.boolean().optional() }).strict()).max(6).default([]),
    grid: z.boolean().default(true),
    /** Tick numbers on the axes; false for a qualitative picture (a trend, not values). */
    numbers: z.boolean().default(true),
    /** Axes at all; false leaves a plain canvas for points, lines and rings (a table seen from above). */
    axes: z.boolean().default(true),
    /** A zig-zag at the foot of the y axis: the axis does not start at zero. */
    yBreak: z.boolean().default(false),
    caption: Label.optional(),
  })
  .strict();

const Code = z
  .object({ scene: z.literal('code'), code: z.string().min(1).max(700), /** Highlighted lines, counted from 1. */ marked: z.array(z.number().int().min(1)).max(8).default([]), lang: z.string().max(16).optional(), caption: Label.optional() })
  .strict();

const Icons = z
  .object({
    scene: z.literal('icons'),
    items: z.array(z.object({ icon: Icon, n: z.number().int().min(0).max(12).default(1), label: Label.optional(), sub: Label.optional(), dim: z.boolean().optional() }).strict()).min(1).max(6),
    /** A sign between the items: +, =, →, vs, : */
    sep: z.string().max(3).optional(),
  })
  .strict();

const Bars = z
  .object({
    scene: z.literal('bars'),
    /** Negative values grow to the left of a zero line (a year with −5 %). */
    /** A bar is one `value` or stacked `parts` (interest and repayment of an instalment). */
    items: z
      .array(
        z
          .object({ label: Label, value: z.number().optional(), parts: z.array(z.object({ value: z.number().min(0), label: Label.optional(), tone: Tone.optional() }).strict()).min(2).max(4).optional(), text: Label.optional(), tone: Tone.optional() })
          .strict()
          .refine((it) => it.value !== undefined || it.parts !== undefined, { message: 'value or parts' }),
      )
      .min(1)
      .max(8),
    /** Value of a full-width bar; without it the largest value fills the width. */
    max: z.number().positive().optional(),
    /** Where the bars start (a cut-off axis that makes small differences look big); an axis row shows it. */
    start: z.number().optional(),
    /** Print each bar's value; false for plain lengths. */
    values: z.boolean().default(true),
    unit: z.string().max(12).optional(),
    caption: Label.optional(),
  })
  .strict();

const Formula = z.object({ scene: z.literal('formula'), tex: z.string().min(1).max(160), note: LongLabel.optional() }).strict();

const Net = z
  .object({ scene: z.literal('net'), layers: z.array(z.number().int().min(1).max(8)).min(2).max(6), labels: z.array(Label).max(6).optional(), /** Highlighted neurons as [layer, index]. */ marked: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(8).default([]) })
  .strict();

const Chat = z
  .object({ scene: z.literal('chat'), messages: z.array(z.object({ who: z.enum(['user', 'ai', 'system', 'tool']), text: z.string().min(1).max(220), name: Label.optional() }).strict()).min(1).max(5) })
  .strict();

/** Two or three sets as overlapping circles (Venn diagram), a number or word per region. */
const Venn = z
  .object({
    scene: z.literal('venn'),
    /** The sets in the order A, B, C. */
    sets: z.array(z.object({ label: Label, tone: Tone.optional() }).strict()).min(2).max(3),
    /** What a region shows: `in` lists the sets it lies in (0 = A, 1 = B, 2 = C), [] is outside all; `marked` hatches it. */
    regions: z.array(z.object({ in: z.array(z.number().int().min(0).max(2)).max(3), label: Label.optional(), marked: z.boolean().optional() }).strict()).max(8).default([]),
    /** Name of the whole set around the circles (draws the frame), e.g. "Klasse 7b". */
    universe: Label.optional(),
    caption: Label.optional(),
  })
  .strict();


/** Fraction pictures side by side: circles or bars cut into equal parts, some shaded. */
const Fractions = z
  .object({
    scene: z.literal('fractions'),
    items: z.array(z.object({ parts: z.number().int().min(1).max(24), shaded: Int0.max(24).default(0), shape: z.enum(['circle', 'bar']).default('circle'), label: Label.optional(), tone: Tone.optional() }).strict()).min(1).max(5),
    /** A sign between the items: +, =, <, > */
    sep: z.string().max(3).optional(),
    caption: Label.optional(),
  })
  .strict();

/** Area model: a rectangle cut into columns and rows (13 · 7 = 10 · 7 + 3 · 7, ⅔ of ¾). */
const Area = z
  .object({
    scene: z.literal('area'),
    cols: z.array(z.object({ size: z.number().positive(), label: Label.optional() }).strict()).min(1).max(12),
    rows: z.array(z.object({ size: z.number().positive(), label: Label.optional() }).strict()).min(1).max(12),
    /** Text inside the cells, row by row ("" leaves a cell empty). */
    cells: z.array(z.array(Cell)).max(12).optional(),
    /** Shaded cells as [row, column] from 0. */
    marked: z.array(z.tuple([Int0, Int0])).max(48).default([]),
    /** Shaded rows in one tone and columns in another: the overlap shows both (a fraction of a fraction). */
    markedRows: z.array(Int0).max(12).default([]),
    markedCols: z.array(Int0).max(12).default([]),
    /** Cells cut away, drawn dashed and empty. */
    cut: z.array(z.tuple([Int0, Int0])).max(48).default([]),
    /** A bracket over all columns (above) or all rows (right) with the whole length: 20 over 18 | 2. */
    total: z.object({ cols: Label, rows: Label }).partial().strict().optional(),
    caption: Label.optional(),
  })
  .strict();

/** Base-ten blocks: hundred flats, ten rods and unit cubes. */
const Blocks = z
  .object({
    scene: z.literal('blocks'),
    groups: z.array(z.object({ hundreds: Int0.max(9).default(0), tens: Int0.max(20).default(0), ones: Int0.max(20).default(0), label: Label.optional(), tone: Tone.optional() }).strict()).min(1).max(3),
    sep: z.string().max(3).optional(),
    caption: Label.optional(),
  })
  .strict();

/** Rays from one vertex with marked angles: adjacent, vertical and straight angles, angles at a point. */
const Angles = z
  .object({
    scene: z.literal('angles'),
    /** Directions of the rays in degrees: 0 points right, 90 up. */
    rays: z.array(z.number()).min(2).max(8),
    /** An arc from ray `from` turning counter-clockwise to ray `to` (indices into rays). */
    arcs: z.array(z.object({ from: Int0, to: Int0, label: Label.optional(), tone: Tone.optional(), right: z.boolean().optional() }).strict()).max(6).default([]),
    /** Names at the tips of the rays; null leaves a ray unnamed. */
    names: z.array(Label.nullable()).max(8).optional(),
    vertex: Label.optional(),
    caption: Label.optional(),
  })
  .strict();

/** A lever or seesaw: a beam on a pivot with loads, pushes and arm lengths. */
const Lever = z
  .object({
    scene: z.literal('lever'),
    /** Beam length and positions along it, in the task's units (0 = left end). */
    length: z.number().positive(),
    pivot: z.number().min(0),
    loads: z.array(z.object({ at: z.number().min(0), label: Label.optional(), icon: Icon.optional(), size: z.number().positive().max(3).default(1), tone: Tone.optional() }).strict()).max(4).default([]),
    /** Pushes or pulls at a point, drawn as arrows. */
    forces: z.array(z.object({ at: z.number().min(0), dir: z.enum(['up', 'down']).default('down'), label: Label.optional(), tone: Tone.optional() }).strict()).max(3).default([]),
    /** Arm lengths: a dimension line from the pivot to `at`. */
    arms: z.array(z.object({ at: z.number().min(0), label: Label }).strict()).max(3).default([]),
    /** Tilt of the beam in degrees (positive: right end down). */
    tilt: z.number().min(-20).max(20).default(0),
    /** A name for the pivot (hinge, axle). */
    pivotLabel: Label.optional(),
    caption: Label.optional(),
  })
  .strict();

const Params = z.discriminatedUnion('scene', [Tape, Dots, Pie, Shapes, Table, Cells, Nodes, Clock, Column, Gates, Opamp, Transistor, Cell_, Pendulum, Orbit, Lens, Ray, Motion, Dice, Coins, Urn, Cards, Scale, Forces, Circuit, Atom, Molecule, Beaker, Plot, Code, Icons, Bars, Formula, Net, Chat, Venn, Fractions, Area, Blocks, Angles, Lever]);

export type FigureParams = z.infer<typeof Params>;
export type FigureScene = FigureParams['scene'];
export type FigureOf<S extends FigureScene> = Extract<FigureParams, { scene: S }>;

/** A bar's length: its value, or the sum of its stacked parts. */
export function barTotal(it: FigureOf<'bars'>['items'][number]): number {
  return it.parts?.length ? it.parts.reduce((s, q) => s + q.value, 0) : (it.value ?? 0);
}

/** 19:05 – the time a clock shows. */
export function clockTime(c: { h: number; m: number }): string {
  return `${c.h}:${String(c.m).padStart(2, '0')}`;
}
export const FIGURE_SCENES = Params.options.map((o) => o.shape.scene.value) as FigureScene[];
export type FigureState = Record<string, never>;

/** A label as text: numbers in the locale's notation. */
export function figureText(v: FigureLabel | undefined, locale: string): string {
  if (v === undefined) return '';
  if (typeof v !== 'number') return v;
  // a printed minus sign, not a hyphen: −128
  const s = formatNumber(v, locale).replace(/^-/, '\u2212');
  // from 10 000 on, digits are grouped (3 000 000 / 3,000,000); years and small numbers stay as they are
  if (Math.abs(v) < 10000 || s.includes('e')) return s;
  const de = locale.startsWith('de');
  const [int, frac] = s.split(de ? ',' : '.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, de ? '\u202F' : ',');
  return frac !== undefined ? `${grouped}${de ? ',' : '.'}${frac}` : grouped;
}

/** Scope of plot expressions: x plus the constants and trigonometry a curve needs. */
/** Keys whose strings are settings, not words the learner reads. */
const NOT_SHOWN = new Set(['scene', 'at', 'tone', 'shape', 'layout', 'dir', 'kind', 'icon', 'expr', 'lang', 'who', 'formula', 'tex', 'code', 'scale', 'id', 'from', 'to', 'el', 'numbers', 'marked', 'in', 'ask']);
/** Keys whose numbers are printed as they are (a count like `n` is drawn, not printed). */
const SHOWN_NUMBERS = new Set(['label', 'text', 'total', 'caption', 'center', 'sub', 'note', 'labels', 'ends', 'body', 'nucleus', 'charge', 'names', 'vertex', 'cells']);

/**
 * Every word and number a figure prints, for checks like "does the picture give the answer away?".
 * Tables, cells and code are data the task is about and are left out.
 */
/** Where a thin lens makes its image: distance b (negative = virtual, in front of the lens; Infinity = none) and magnification m. */
export function lensImage(p: { kind: 'converging' | 'diverging'; f: number; object: number }): { b: number; m: number } {
  const f = p.kind === 'converging' ? p.f : -p.f;
  const g = p.object;
  if (Math.abs(g - f) < 1e-9) return { b: Infinity, m: Infinity };
  const b = (f * g) / (g - f);
  return { b, m: -b / g };
}

/** The refracted angle of a ray figure, or a total internal reflection. */
export function rayPath(p: { angle: number; out?: number; n?: [number, number] }): { out: number; total: boolean } {
  if (p.out !== undefined) return { out: p.out, total: false };
  if (p.n) {
    const s = (p.n[0] / p.n[1]) * Math.sin((p.angle * Math.PI) / 180);
    if (s >= 1) return { out: 90, total: true };
    return { out: (Math.asin(s) * 180) / Math.PI, total: false };
  }
  return { out: p.angle * 0.75, total: false };
}

export function figureLabels(p: FigureParams): string[] {
  if (p.scene === 'table' || p.scene === 'cells' || p.scene === 'code') return [];
  const out: string[] = [];
  const walk = (v: unknown, key: string): void => {
    if (NOT_SHOWN.has(key)) return;
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'number') {
      if (SHOWN_NUMBERS.has(key)) out.push(String(v));
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, key === 'labels' ? 'labels' : k);
  };
  walk(p, '');
  return out;
}

export function plotValue(expr: string, x: number): number {
  const v = evaluate(expr, { x, pi: Math.PI, e: Math.E });
  return typeof v === 'number' ? v : NaN;
}

/** The atoms and bonds of a molecule figure – its own or the ready-made one. */
export function moleculeOf(p: FigureOf<'molecule'>): { atoms: { el: string; x: number; y: number; charge?: string }[]; bonds: [number, number, number][] } | null {
  if (p.atoms) return { atoms: p.atoms, bonds: (p.bonds ?? []) as [number, number, number][] };
  return p.formula ? (MOLECULES[p.formula] ?? null) : null;
}

/** Layers of a tree layout: every node one level below its deepest parent. */
export function nodeLayers(p: FigureOf<'nodes'>): string[][] {
  const depth = new Map<string, number>(p.nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < p.nodes.length; pass++) {
    let moved = false;
    for (const e of p.edges) {
      const d = (depth.get(e.from) ?? 0) + 1;
      if (depth.has(e.to) && d > depth.get(e.to)! && d < p.nodes.length) {
        depth.set(e.to, d);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const layers: string[][] = [];
  for (const n of p.nodes) (layers[depth.get(n.id)!] ??= []).push(n.id);
  return layers.filter(Boolean);
}

/** The edges that are drawn: the given ones, or the chain a flow or cycle implies. */
export function nodeEdges(p: FigureOf<'nodes'>): FigureOf<'nodes'>['edges'] {
  if (p.edges.length || (p.layout !== 'flow' && p.layout !== 'cycle')) return p.edges;
  const chain = p.nodes.slice(1).map((n, i) => ({ from: p.nodes[i].id, to: n.id }));
  return p.layout === 'cycle' ? [...chain, { from: p.nodes[p.nodes.length - 1].id, to: p.nodes[0].id }] : chain;
}

const PART_NAMES: Record<(typeof CIRCUIT_PARTS)[number], [string, string]> = {
  resistor: ['Widerstand', 'resistor'],
  lamp: ['Lampe', 'lamp'],
  switch: ['geschlossener Schalter', 'closed switch'],
  'open-switch': ['offener Schalter', 'open switch'],
  led: ['LED', 'LED'],
  capacitor: ['Kondensator', 'capacitor'],
  ammeter: ['Amperemeter', 'ammeter'],
  voltmeter: ['Voltmeter', 'voltmeter'],
  motor: ['Motor', 'motor'],
  coil: ['Spule', 'coil'],
  fuse: ['Sicherung', 'fuse'],
  diode: ['Diode in Durchlassrichtung', 'diode, forward'],
  'diode-reverse': ['Diode in Sperrrichtung', 'diode, reverse'],
};
const SHAPE_NAMES: Record<(typeof FIGURE_SHAPES)[number], [string, string]> = {
  circle: ['Kreis', 'circle'],
  square: ['Quadrat', 'square'],
  rect: ['Rechteck', 'rectangle'],
  triangle: ['Dreieck', 'triangle'],
  rtriangle: ['rechtwinkliges Dreieck', 'right triangle'],
  parallelogram: ['Parallelogramm', 'parallelogram'],
  trapezoid: ['Trapez', 'trapezoid'],
  polygon: ['regelmäßiges Vieleck', 'regular polygon'],
  lshape: ['L-förmige Fläche', 'L-shaped figure'],
  cube: ['Würfel', 'cube'],
  cuboid: ['Quader', 'cuboid'],
  cylinder: ['Zylinder', 'cylinder'],
  sphere: ['Kugel', 'sphere'],
  cone: ['Kegel', 'cone'],
  pyramid: ['Pyramide', 'pyramid'],
};
const DIM_NAMES: Record<string, [string, string]> = {
  w: ['Breite', 'width'],
  h: ['Höhe', 'height'],
  d: ['Tiefe', 'depth'],
  r: ['Radius', 'radius'],
  dia: ['Durchmesser', 'diameter'],
  hyp: ['Hypotenuse', 'hypotenuse'],
  a: ['linke Seite', 'left side'],
  b: ['rechte Seite', 'right side'],
  angle: ['Winkel', 'angle'],
  angle2: ['zweiter Winkel', 'second angle'],
  angle3: ['Winkel oben', 'top angle'],
  diag: ['Diagonale', 'diagonal'],
  ext: ['Außenwinkel', 'exterior angle'],
  center: ['Beschriftung', 'label'],
};
const POLYGON_NAMES: [string, string][] = [['Dreieck', 'triangle'], ['Viereck', 'quadrilateral'], ['Fünfeck', 'pentagon'], ['Sechseck', 'hexagon'], ['Siebeneck', 'heptagon'], ['Achteck', 'octagon'], ['Neuneck', 'nonagon'], ['Zehneck', 'decagon'], ['Elfeck', 'hendecagon'], ['Zwölfeck', 'dodecagon']];
const DIR_NAMES: Record<string, [string, string]> = { up: ['nach oben', 'up'], down: ['nach unten', 'down'], left: ['nach links', 'left'], right: ['nach rechts', 'right'] };

function describeFigure(p: FigureParams, locale: string): string {
  const L = (v: FigureLabel | undefined) => figureText(v, locale);
  const tr = (de: string, en: string) => t(locale, de, en);
  const list = (xs: string[]) => xs.filter(Boolean).join(', ');
  switch (p.scene) {
    case 'tape':
      return `${tr('Streifenmodell', 'Bar model')}: ${p.rows.map((r) => `${r.label !== undefined ? `${L(r.label)}: ` : ''}${r.parts.map((x) => `${x.n > 1 ? `${x.n} × ` : ''}${L(x.text) || tr('ein Teil', 'a part')}`).join(' | ')}${r.total !== undefined ? ` (${tr('zusammen', 'in total')} ${L(r.total)})` : ''}${r.braces.map((b) => `, ${tr('Teile', 'parts')} ${b.from + 1}–${b.to + 1}: ${L(b.label)}`).join('')}`).join('; ')}.`;
    case 'dots': {
      if (p.groups) return `${tr('Mengenbild', 'Picture of amounts')}: ${list(p.groups.map((g) => `${g.n}${g.icon ? ` ${g.icon}` : ''}${g.label !== undefined ? ` ${L(g.label)}` : ''}`))}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
      const total = (p.rows ?? 1) * (p.cols ?? 1);
      return `${tr(`Feld aus ${p.rows ?? 1} Reihen mit je ${p.cols ?? 1}`, `Array of ${p.rows ?? 1} rows of ${p.cols ?? 1}`)}${p.marked !== undefined ? tr(`, ${p.marked} von ${total} hervorgehoben`, `, ${p.marked} of ${total} highlighted`) : ''}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'pie':
      return `${p.ring ? tr('Ringdiagramm', 'Ring chart') : tr('Kreisdiagramm', 'Pie chart')}: ${list(p.slices.map((s) => `${s.label !== undefined ? `${L(s.label)} ` : ''}${formatNumber(s.value, locale)}`))}.`;
    case 'shapes':
      return `${list(
        p.items.map((it) => {
          const dims = Object.entries(it.labels).map(([k, v]) => `${tr(...DIM_NAMES[k])} ${L(v as FigureLabel)}`);
          const name = it.shape === 'polygon' ? `${tr('regelmäßiges', 'regular')} ${tr(...POLYGON_NAMES[(it.sides ?? 6) - 3])}${it.corners?.some((c) => L(c)) ? `, ${tr('Winkel an den Ecken', 'corner angles')} ${it.corners.map((c) => L(c) || '·').join(', ')}` : ''}` : tr(...SHAPE_NAMES[it.shape]);
          return `${it.n > 1 ? `${it.n} × ` : ''}${name}${dims.length ? ` (${dims.join(', ')})` : ''}${it.caption !== undefined ? ` – ${L(it.caption)}` : ''}`;
        }),
      )}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'table':
      return `${tr('Tabelle', 'Table')}${p.head ? ` (${p.head.map(L).join(' | ')})` : ''}: ${p.rows.map((r) => r.map(L).join(' | ')).join('; ')}.${p.struck.length ? ` ${tr('Durchgestrichen', 'Crossed out')}: ${p.struck.map(([r, c]) => L(p.rows[r]?.[c] ?? '')).filter(Boolean).join(', ')}.` : ''}`;
    case 'cells':
      return `${p.layout === 'stack' ? tr('Stapel, von unten nach oben', 'Stack, bottom to top') : tr('Felder', 'Cells')}: ${p.items.map(L).join(', ')}.${p.pointers.length ? ` ${list(p.pointers.map((q) => `${L(q.label)} → ${tr('Feld', 'cell')} ${q.at}`))}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'nodes': {
      const name = new Map(p.nodes.map((n) => [n.id, L(n.label)]));
      const edges = nodeEdges(p);
      const arrow = p.directed === false || (p.directed === undefined && p.layout === 'graph') ? '–' : '→';
      const kind = p.layout === 'tree' ? tr('Baum', 'Tree') : p.layout === 'cycle' ? tr('Kreislauf', 'Cycle') : p.layout === 'graph' ? tr('Graph', 'Graph') : tr('Ablauf', 'Flow');
      return `${kind}: ${list(p.nodes.map((n) => `${L(n.label)}${n.sub !== undefined ? ` (${L(n.sub)})` : ''}`))}. ${list(edges.map((e) => `${name.get(e.from) ?? e.from} ${arrow} ${name.get(e.to) ?? e.to}${e.label !== undefined ? ` (${L(e.label)})` : ''}`))}.`;
    }
    case 'pendulum': {
      const pos = { left: tr('links', 'left'), middle: tr('unten in der Mitte', 'at the bottom'), right: tr('rechts', 'right') };
      const named = (['left', 'middle', 'right'] as const).filter((k) => p.labels[k] !== undefined).map((k) => `${pos[k]}: ${L(p.labels[k])}`);
      return `${tr('Pendel', 'Pendulum')}${p.length !== undefined ? ` ${tr('der Länge', 'of length')} ${L(p.length)}` : ''}, ${tr(`schwingt bis ${p.angle}° zu jeder Seite`, `swings up to ${p.angle}° to each side`)}; ${tr('die Kugel ist', 'the bob is')} ${pos[p.at]}.${p.height !== undefined ? ` ${tr('Höhenunterschied', 'Height difference')}: ${L(p.height)}.` : ''}${named.length ? ` ${list(named)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'lens': {
      const { b, m } = lensImage(p);
      const name = p.kind === 'converging' ? tr('Sammellinse', 'Converging lens') : tr('Zerstreuungslinse', 'Diverging lens');
      const img = !p.image ? '' : !Number.isFinite(b) ? ` ${tr('Die Strahlen laufen danach parallel – kein Bild.', 'The rays leave parallel – no image.')}` : b > 0 ? ` ${tr(`Bild hinter der Linse, umgekehrt, ${Math.abs(m) > 1.02 ? 'vergrößert' : Math.abs(m) < 0.98 ? 'verkleinert' : 'gleich groß'}`, `Image behind the lens, upside down, ${Math.abs(m) > 1.02 ? 'larger' : Math.abs(m) < 0.98 ? 'smaller' : 'the same size'}`)}${p.labels.image !== undefined ? ` (${L(p.labels.image)})` : ''}.` : ` ${tr(`Scheinbares Bild vor der Linse, aufrecht, ${Math.abs(m) > 1.02 ? 'vergrößert' : 'verkleinert'}`, `Virtual image in front of the lens, upright, ${Math.abs(m) > 1.02 ? 'larger' : 'smaller'}`)}${p.labels.image !== undefined ? ` (${L(p.labels.image)})` : ''}.`;
      const ls = [p.labels.f !== undefined ? `f = ${L(p.labels.f)}` : '', p.labels.g !== undefined ? `g = ${L(p.labels.g)}` : '', p.labels.b !== undefined ? `b = ${L(p.labels.b)}` : ''].filter(Boolean);
      return `${name}${tr(' mit Brennpunkten auf beiden Seiten', ' with focal points on both sides')}; ${tr('ein Gegenstand', 'an object')}${p.labels.object !== undefined ? ` (${L(p.labels.object)})` : ''} ${tr('steht davor', 'stands in front')}${p.object > p.f ? tr(' außerhalb der Brennweite', ' beyond the focal length') : p.object < p.f ? tr(' innerhalb der Brennweite', ' inside the focal length') : tr(' genau im Brennpunkt', ' exactly at the focal point')}.${img}${ls.length ? ` ${ls.join(', ')}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'ray': {
      const r = rayPath(p);
      const media = p.media ? ` (${L(p.media[0])} | ${L(p.media[1])})` : '';
      const lin = p.labels.in !== undefined ? ` ${L(p.labels.in)}` : '';
      if (p.kind === 'reflect') return `${tr('Ein Lichtstrahl trifft auf einen Spiegel und wird zurückgeworfen', 'A light ray hits a mirror and is reflected')}: ${tr('Einfallswinkel', 'angle of incidence')}${lin} = ${tr('Reflexionswinkel', 'angle of reflection')}${p.labels.reflected !== undefined ? ` ${L(p.labels.reflected)}` : ''}, ${tr('beide zum Lot gemessen', 'both measured from the normal')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
      if (r.total) return `${tr('Ein Lichtstrahl trifft auf die Grenze zweier Stoffe', 'A light ray meets the boundary of two media')}${media} ${tr('und wird vollständig zurückgeworfen (Totalreflexion)', 'and is reflected completely (total internal reflection)')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
      return `${tr('Ein Lichtstrahl trifft auf die Grenze zweier Stoffe', 'A light ray meets the boundary of two media')}${media} ${tr(`und wird ${r.out < p.angle ? 'zum Lot hin' : r.out > p.angle ? 'vom Lot weg' : 'nicht'} gebrochen`, `and bends ${r.out < p.angle ? 'towards the normal' : r.out > p.angle ? 'away from the normal' : 'not at all'}`)}${lin || p.labels.out !== undefined ? ` (${[p.labels.in !== undefined ? `${tr('einfallend', 'in')} ${L(p.labels.in)}` : '', p.labels.out !== undefined ? `${tr('gebrochen', 'out')} ${L(p.labels.out)}` : ''].filter(Boolean).join(', ')})` : ''}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'motion': {
      const dir = (v: number) => (v > 0 ? tr('nach rechts', 'to the right') : v < 0 ? tr('nach links', 'to the left') : tr('in Ruhe', 'at rest'));
      const rows = p.rows.map((r) => {
        const bs = r.bodies.map((b) => `${b.label !== undefined ? L(b.label) : b.icon ?? tr('Körper', 'body')} ${dir(b.v)}${b.vLabel !== undefined ? ` (${L(b.vLabel)})` : ''}`);
        return `${r.label !== undefined ? `${L(r.label)}: ` : ''}${list(bs)}${r.joined ? tr(', aneinander', ', together') : ''}${r.spring ? tr(', Feder dazwischen', ', a spring between them') : ''}${r.wall ? tr(`, Wand ${r.wall === 'left' ? 'links' : 'rechts'}`, `, wall on the ${r.wall}`) : ''}`;
      });
      return `${tr('Bewegung', 'Motion')}: ${rows.join('; ')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'orbit':
      return `${tr('Kreisbahn', 'Circular path')}: ${p.body.label !== undefined ? L(p.body.label) : p.body.icon ?? tr('ein Körper', 'a body')} ${tr('kreist um', 'circles around')} ${p.center.label !== undefined ? L(p.center.label) : p.center.icon ?? tr('die Mitte', 'the centre')}${p.clockwise ? tr(' im Uhrzeigersinn', ' clockwise') : ''}.${p.velocity !== undefined ? ` ${tr('Geschwindigkeit entlang der Bahn', 'Velocity along the path')}: ${L(p.velocity)}.` : ''}${p.force !== undefined ? ` ${tr('Kraft zur Mitte', 'Force towards the centre')}: ${L(p.force)}.` : ''}${p.radius !== undefined ? ` Radius: ${L(p.radius)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'cell': {
      const name = (part: CellPart) => tr(...CELL_PART_NAMES[part]);
      const kind = p.kind === 'animal' ? tr('Tierzelle', 'Animal cell') : p.kind === 'plant' ? tr('Pflanzenzelle', 'Plant cell') : tr('Bakterienzelle', 'Bacterial cell');
      const named = Object.entries(p.labels) as [CellPart, FigureLabel][];
      // a label that asks for a part's name must not name the part
      const asked = named.filter(([, v]) => L(v).includes('?')).length;
      const shown = named.filter(([, v]) => !L(v).includes('?')).map(([k, v]) => (L(v) === name(k) ? L(v) : `${L(v)} (${name(k)})`));
      return `${kind}.${shown.length ? ` ${tr('Beschriftet', 'Labelled')}: ${list(shown)}.` : ''}${asked ? ` ${asked > 1 ? tr(`${asked} Teile sind mit ? beschriftet.`, `${asked} parts are labelled ?.`) : tr('Ein Teil ist mit ? beschriftet.', 'One part is labelled ?.')}` : ''}${p.marked && !named.some(([k, v]) => k === p.marked && L(v).includes('?')) ? ` ${tr('Ein Teil ist eingekreist.', 'One part is circled.')}` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'column': {
      const rows = p.rows.map((r) => columnDigits(r, locale).trim());
      // one carry digit per column: "11 " reads 1, 1
      const carry = [...(p.carry ?? '')].filter((d) => /\d/.test(d)).join(', ');
      const res = p.result !== undefined ? columnDigits(p.result, locale).trim() : undefined;
      return `${p.op === '+' ? tr('Schriftliche Addition', 'Written addition') : tr('Schriftliche Subtraktion', 'Written subtraction')}: ${rows.join(` ${p.op} `)}${res !== undefined ? ` = ${res}` : ''}.${carry ? ` ${tr('Übertrag', 'Carry')}: ${carry}.` : ''}${p.dropped ? ` ${tr(`Die vorderste${p.dropped > 1 ? 'n' : ''} ${p.dropped > 1 ? `${p.dropped} Ziffern fallen` : 'Ziffer fällt'} weg.`, `The leading ${p.dropped > 1 ? `${p.dropped} digits fall` : 'digit falls'} away.`)}` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'gates': {
      const shown = gateShown(p);
      const kind = (k: GateKind) => (p.names ? tr(...GATE_NAMES[k]) : tr('ein Gatter', 'a gate'));
      const name = (id: string) => {
        const i = p.inputs.find((x) => x.id === id);
        if (i) return L(i.label);
        const g = p.gates.find((x) => x.id === id);
        return g ? (g.label !== undefined ? L(g.label) : kind(g.kind)) : id;
      };
      const val = (id: string) => (shown.has(id) ? ` = ${shown.get(id)}` : p.ask.includes(id) ? ' = ?' : '');
      const gates = p.gates.map((g) => `${kind(g.kind)}${g.label !== undefined ? ` (${L(g.label)})` : ''} ${tr('aus', 'of')} ${g.in.map(name).join(tr(' und ', ' and '))}${shown.has(g.id) ? ` ${tr('ergibt', 'gives')} ${shown.get(g.id)}` : ''}`);
      return `${tr('Logikschaltung', 'Logic circuit')}: ${tr('Eingänge', 'inputs')} ${list(p.inputs.map((i) => `${L(i.label)}${val(i.id)}`))}. ${gates.join('; ')}. ${p.outputs.length > 1 ? tr('Ausgänge', 'Outputs') : tr('Ausgang', 'Output')} ${list(p.outputs.map((o) => `${L(o.label)}${val(o.from)}`))}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'opamp': {
      const names = { inverting: tr('Invertierender Verstärker', 'Inverting amplifier'), noninverting: tr('Nichtinvertierender Verstärker', 'Non-inverting amplifier'), follower: tr('Spannungsfolger', 'Voltage follower'), comparator: tr('Komparator', 'Comparator'), differential: tr('Differenzverstärker', 'Differential amplifier') };
      const labels = Object.values(p.labels).map((v) => L(v as FigureLabel));
      return `${names[p.kind]} ${tr('mit Operationsverstärker', 'with an op-amp')}.${labels.length ? ` ${tr('Beschriftet', 'Labelled')}: ${list(labels)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'transistor': {
      const names = {
        npn: tr('npn-Transistor mit Basis, Kollektor und Emitter', 'npn transistor with base, collector and emitter'),
        pnp: tr('pnp-Transistor mit Basis, Kollektor und Emitter', 'pnp transistor with base, collector and emitter'),
        nmos: tr('n-Kanal-MOSFET mit Gate, Drain und Source', 'n-channel MOSFET with gate, drain and source'),
        pmos: tr('p-Kanal-MOSFET mit Gate, Drain und Source', 'p-channel MOSFET with gate, drain and source'),
        switch: tr('Transistor als Schalter: Lampe zwischen Versorgung und Kollektor, Basiswiderstand am Eingang', 'Transistor as a switch: lamp between supply and collector, base resistor at the input'),
        cmos: tr('CMOS-Inverter: pMOS zur Versorgung, nMOS nach Masse', 'CMOS inverter: pMOS to the supply, nMOS to ground'),
      };
      const state = p.kind === 'switch' && p.on !== undefined ? ` ${p.on ? tr('Der Transistor leitet, die Lampe leuchtet.', 'The transistor conducts, the lamp is lit.') : tr('Der Transistor sperrt, die Lampe ist aus.', 'The transistor is off, the lamp is dark.')}` : p.kind === 'cmos' && p.input !== undefined ? ` ${tr('Eingang', 'Input')} ${p.input}: ${p.input ? tr('der nMOS leitet', 'the nMOS conducts') : tr('der pMOS leitet', 'the pMOS conducts')}.` : '';
      const labels = Object.values(p.labels).map((v) => L(v as FigureLabel));
      return `${names[p.kind]}.${state}${labels.length ? ` ${tr('Beschriftet', 'Labelled')}: ${list(labels)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'clock':
      return `${p.clocks.length > 1 ? tr('Uhren', 'Clocks') : tr('Uhr', 'Clock')}: ${p.clocks.map((c) => `${clockTime(c)}${c.label !== undefined ? ` (${L(c.label)})` : ''}`).join(p.sep ? ` → ${p.sep} → ` : ', ')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'dice':
      return `${tr('Würfel zeigen', 'Dice show')} ${p.values.join(', ')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'coins':
      return `${tr('Münzen', 'Coins')}: ${p.faces.join(', ')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'fractions':
      return `${tr('Bruchbilder', 'Fraction pictures')}: ${p.items.map((it) => `${it.shape === 'bar' ? tr('Streifen', 'bar') : tr('Kreis', 'circle')} ${tr('in', 'in')} ${it.parts} ${tr('gleichen Teilen', 'equal parts')}, ${it.shaded} ${tr('gefärbt', 'shaded')}${it.label !== undefined ? ` (${L(it.label)})` : ''}`).join(` ${p.sep ?? ','} `)}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'area': {
      const named = (xs: { label?: FigureLabel }[]) => xs.map((x) => L(x.label) || '·').join(' | ');
      const cells = p.cells?.length ? ` ${tr('In den Feldern', 'In the cells')}: ${p.cells.map((r) => r.map(L).join(' | ')).join('; ')}.` : '';
      const shade = p.markedRows.length || p.markedCols.length ? ` ${tr(`${p.markedRows.length} von ${p.rows.length} Zeilen und ${p.markedCols.length} von ${p.cols.length} Spalten gefärbt`, `${p.markedRows.length} of ${p.rows.length} rows and ${p.markedCols.length} of ${p.cols.length} columns shaded`)}.` : '';
      return `${tr('Flächenmodell', 'Area model')}: ${p.cols.length} ${tr('Spalten', 'columns')} (${named(p.cols)}), ${p.rows.length} ${tr('Zeilen', 'rows')} (${named(p.rows)}).${cells}${shade}${p.marked.length ? ` ${p.marked.length} ${tr('Felder markiert', 'cells marked')}.` : ''}${p.cut.length ? ` ${p.cut.length} ${tr('Felder weggeschnitten', 'cells cut away')}.` : ''}${p.total?.cols !== undefined ? ` ${tr('Alle Spalten zusammen', 'All columns together')}: ${L(p.total.cols)}.` : ''}${p.total?.rows !== undefined ? ` ${tr('Alle Zeilen zusammen', 'All rows together')}: ${L(p.total.rows)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'blocks':
      return `${tr('Zehnerblöcke', 'Base-ten blocks')}: ${p.groups.map((g) => `${g.label !== undefined ? `${L(g.label)}: ` : ''}${[g.hundreds ? `${g.hundreds} ${tr('Hunderter', 'hundreds')}` : '', g.tens ? `${g.tens} ${tr('Zehner', 'tens')}` : '', g.ones ? `${g.ones} ${tr('Einer', 'ones')}` : ''].filter(Boolean).join(', ') || tr('leer', 'empty')}`).join(` ${p.sep ?? ';'} `)}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'angles': {
      const straight = p.rays.some((a, i) => p.rays.some((b, j) => j > i && Math.abs(((((a - b) % 360) + 360) % 360) - 180) < 0.5));
      const arcs = p.arcs.map((a) => `${a.right ? tr('rechter Winkel', 'right angle') : tr('Winkel', 'angle')}${a.label !== undefined ? ` ${L(a.label)}` : ''}${p.names?.[a.from] != null && p.names?.[a.to] != null ? ` ${tr('zwischen', 'between')} ${L(p.names[a.from]!)} ${tr('und', 'and')} ${L(p.names[a.to]!)}` : ''}`);
      return `${tr(`${p.rays.length} Strahlen von einem Punkt`, `${p.rays.length} rays from one point`)}${p.vertex !== undefined ? ` ${L(p.vertex)}` : ''}${straight ? tr(', zwei davon bilden eine Gerade', ', two of them form a straight line') : ''}.${arcs.length ? ` ${list(arcs)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'lever': {
      const at = (x: number) => `${tr('bei', 'at')} ${formatNumber(x, locale)}`;
      return `${tr('Hebel', 'Lever')}: ${tr('Balken der Länge', 'beam of length')} ${formatNumber(p.length, locale)}, ${tr('Drehpunkt', 'pivot')}${p.pivotLabel !== undefined ? ` (${L(p.pivotLabel)})` : ''} ${at(p.pivot)}.${p.loads.length ? ` ${tr('Lasten', 'Loads')}: ${list(p.loads.map((l) => `${l.label !== undefined ? `${L(l.label)} ` : ''}${at(l.at)}`))}.` : ''}${p.forces.length ? ` ${tr('Kräfte', 'Forces')}: ${list(p.forces.map((f) => `${f.label !== undefined ? `${L(f.label)} ` : ''}${tr(...DIR_NAMES[f.dir])} ${at(f.at)}`))}.` : ''}${p.arms.length ? ` ${tr('Hebelarme', 'Arms')}: ${list(p.arms.map((a) => L(a.label)))}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'venn': {
      const names = p.sets.map((x) => L(x.label));
      const region = (inn: number[]) => {
        const sorted = [...new Set(inn)].sort();
        if (!sorted.length) return tr('außerhalb aller Mengen', 'outside all sets');
        const inside = sorted.map((i) => names[i]).join(tr(' und ', ' and '));
        const rest = names.filter((_n, i) => !sorted.includes(i));
        if (sorted.length === 1) return `${tr('nur', 'only')} ${inside}`;
        return rest.length ? `${inside} (${tr('ohne', 'not')} ${rest.join(', ')})` : inside;
      };
      const parts = p.regions.map((r) => `${region(r.in)}${r.label !== undefined ? `: ${L(r.label)}` : ''}${r.marked ? ` (${tr('markiert', 'marked')})` : ''}`);
      return `${tr('Mengendiagramm', 'Venn diagram')}${p.universe !== undefined ? ` ${tr('in', 'within')} ${L(p.universe)}` : ''} ${tr('mit', 'with')} ${list(names)}${parts.length ? `: ${parts.join('; ')}` : ''}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'urn':
      return `${tr('Urne mit', 'Urn with')} ${list(p.balls.map((b) => `${b.n} ${b.label !== undefined ? L(b.label) : tr('Kugeln', 'balls')}`))}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'cards':
      return `${tr('Karten', 'Cards')}: ${p.cards.join(', ')}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'scale': {
      const u = p.unit ? ` ${p.unit}` : '';
      const jumps = p.jumps.length ? ` ${tr('Sprünge', 'Hops')}: ${list(p.jumps.map((j) => `${j.label !== undefined ? `${L(j.label)} ` : ''}${tr('von', 'from')} ${formatNumber(j.from, locale)} ${tr('nach', 'to')} ${formatNumber(j.to, locale)}`))}.` : '';
      const sv = (v: number) => formatNumber(Math.round((v * (p.second?.factor ?? 1) + (p.second?.offset ?? 0)) * 1e6) / 1e6, locale);
      const second = p.second ? ` ${tr('Darunter eine zweite Zahlenreihe', 'Below it a second row of numbers')} ${tr('von', 'from')} ${sv(p.min)} ${tr('bis', 'to')} ${sv(p.max)}${p.second.unit ? ` ${p.second.unit}` : ''}.` : '';
      return `${p.vertical ? tr('Senkrechte Skala von', 'Upright scale from') : tr('Skala von', 'Scale from')} ${formatNumber(p.min, locale)} ${tr('bis', 'to')} ${formatNumber(p.max, locale)}${u}${p.ends ? ` (${L(p.ends[0])} … ${L(p.ends[1])})` : ''}.${p.marks.length ? ` ${list(p.marks.map((m) => `${m.label !== undefined ? `${L(m.label)} ` : ''}${tr('bei', 'at')} ${formatNumber(m.at, locale)}${u}`))}.` : ''}${p.ranges.length ? ` ${list(p.ranges.map((r) => `${r.label !== undefined ? `${L(r.label)}: ` : ''}${formatNumber(r.from, locale)}–${formatNumber(r.to, locale)}${u}`))}.` : ''}${jumps}${second}`;
    }
    case 'forces':
      return `${p.body !== undefined ? `${L(p.body)}: ` : ''}${tr('Kraftpfeile', 'force arrows')} – ${list(p.arrows.map((a) => `${L(a.label)} ${typeof a.dir === 'number' ? `${a.dir}°` : tr(...DIR_NAMES[a.dir])}`))}.${p.incline ? ` ${tr(`Schiefe Ebene mit ${p.incline}°.`, `Inclined plane at ${p.incline}°.`)}` : ''}`;
    case 'circuit': {
      const part = (c: z.infer<typeof CircuitPart>) => `${tr(...PART_NAMES[c.kind])}${c.label !== undefined ? ` ${L(c.label)}` : ''}`;
      return `${tr('Stromkreis', 'Circuit')}${p.source !== undefined && p.source !== 'none' ? ` (${p.ac ? tr('Wechselspannung', 'alternating source') : tr('Quelle', 'source')} ${L(p.source)})` : p.ac ? ` (${tr('Wechselspannung', 'alternating source')})` : ''}: ${p.parts.map((x) => ('parallel' in x ? `${tr('parallel', 'in parallel')} [${x.parallel.map(part).join(' | ')}]` : part(x))).join(` ${tr('in Reihe mit', 'in series with')} `)}.`;
    }
    case 'atom':
      return `${tr('Atommodell', 'Atom model')} ${p.symbol}${p.charge ?? ''}: ${tr('Schalen mit', 'shells with')} ${p.shells.join(', ')} ${tr('Elektronen', 'electrons')}.${p.nucleus !== undefined ? ` ${tr('Kern', 'Nucleus')}: ${L(p.nucleus)}.` : ''}${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    case 'molecule': {
      const m = moleculeOf(p);
      return `${tr('Molekül', 'Molecule')}${p.formula ? ` ${p.formula}` : ''}: ${m ? m.atoms.map((a) => a.el + (a.charge ?? '')).join(', ') : ''}.${p.caption !== undefined ? ` ${L(p.caption)}` : ''}`;
    }
    case 'beaker':
      return `${p.vessels.length > 1 ? tr('Gefäße', 'Vessels') : tr('Gefäß', 'Vessel')}: ${list(p.vessels.map((v) => `${v.label !== undefined ? `${L(v.label)}, ` : ''}${tr('gefüllt zu', 'filled to')} ${Math.round(Math.max(v.level, ...v.layers.map((q) => q.level)) * 100)} %${v.layers.length ? ` ${tr('in Schichten', 'in layers')} (${v.layers.map((q) => q.label !== undefined ? L(q.label) : `${Math.round(q.level * 100)} %`).join(', ')})` : ''}${v.particles.length ? `, ${v.particles.reduce((s, q) => s + q.n, 0)} ${tr('Teilchen', 'particles')}` : ''}${v.caption !== undefined ? ` – ${L(v.caption)}` : ''}`))}.`;
    case 'plot':
      return `${!p.axes ? tr('Skizze', 'Sketch') : !p.numbers ? `${tr('Koordinatensystem ohne Zahlen', 'Coordinate plane without numbers')}${p.xLabel !== undefined || p.yLabel !== undefined ? ` (${[p.xLabel !== undefined ? `x ${L(p.xLabel)}` : '', p.yLabel !== undefined ? `y ${L(p.yLabel)}` : ''].filter(Boolean).join(', ')})` : ''}` : `${tr('Koordinatensystem', 'Coordinate plane')} (x ${formatNumber(p.x[0], locale)}…${formatNumber(p.x[1], locale)}${p.xLabel !== undefined ? ` ${L(p.xLabel)}` : ''}, y ${formatNumber(p.y[0], locale)}…${formatNumber(p.y[1], locale)}${p.yLabel !== undefined ? ` ${L(p.yLabel)}` : ''})`}${p.yBreak ? tr(', die y-Achse beginnt nicht bei null', ', the y axis does not start at zero') : ''}.${p.circles.length ? ` ${list(p.circles.map((c) => `${tr('Kreis um', 'ring around')} (${formatNumber(c.x, locale)} | ${formatNumber(c.y, locale)})${c.label !== undefined ? ` ${L(c.label)}` : ''}`))}.` : ''}${p.fns.length ? ` ${tr('Kurven', 'Curves')}: ${list(p.fns.map((f) => (f.label !== undefined ? L(f.label) : `y = ${f.expr}`)))}.` : ''}${p.points.length ? ` ${p.points.length} ${tr('Punkte', 'points')}${p.points.some((q) => q.label !== undefined) ? `: ${list(p.points.filter((q) => q.label !== undefined).map((q) => `${L(q.label)} (${formatNumber(q.x, locale)} | ${formatNumber(q.y, locale)})`))}` : ''}.` : ''}${p.lines.length ? ` ${list(p.lines.map((l) => `${l.arrow ? tr('Pfeil', 'Arrow') : tr('Strecke', 'Segment')}${l.label !== undefined ? ` ${L(l.label)}` : ''}`))}.` : ''}`;
    case 'code':
      return `${tr('Programmtext', 'Code')}${p.lang ? ` (${p.lang})` : ''}: ${p.code.trim().split('\n').join(' ⏎ ')}`;
    case 'icons':
      return `${p.items.map((i) => `${i.n > 1 ? `${i.n} × ` : ''}${i.icon}${i.label !== undefined ? ` ${L(i.label)}` : ''}${i.sub !== undefined ? ` (${L(i.sub)})` : ''}`).join(` ${p.sep ?? ','} `)}.`;
    case 'bars': {
      const u = p.unit ? ` ${p.unit}` : '';
      const stack = (i: (typeof p.items)[number]) => (i.parts?.length ? ` (${i.parts.map((q) => `${q.label !== undefined ? `${L(q.label)} ` : ''}${formatNumber(q.value, locale)}${u}`).join(' + ')})` : '');
      return `${tr('Balken', 'Bars')}${p.start !== undefined ? tr(` (Achse beginnt bei ${formatNumber(p.start, locale)}${u})`, ` (axis starts at ${formatNumber(p.start, locale)}${u})`) : ''}: ${list(p.items.map((i) => `${L(i.label)} ${i.text !== undefined ? L(i.text) : formatNumber(barTotal(i), locale) + u}${stack(i)}`))}.`;
    }
    case 'formula':
      return `${tr('Formel', 'Formula')}: ${p.tex}${p.note !== undefined ? ` – ${L(p.note)}` : ''}`;
    case 'net':
      return `${tr('Neuronales Netz mit Schichten aus', 'Neural network with layers of')} ${p.layers.join(', ')} ${tr('Neuronen', 'neurons')}${p.labels?.length ? ` (${p.labels.map(L).join(', ')})` : ''}.`;
    case 'chat':
      return p.messages.map((m) => `${m.name !== undefined ? L(m.name) : m.who === 'user' ? tr('Mensch', 'User') : m.who === 'ai' ? tr('KI', 'AI') : m.who === 'tool' ? tr('Werkzeug', 'Tool') : 'System'}: ${m.text}`).join(' · ');
  }
}

function lintFigure(p: FigureParams, locale: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const err = (code: string, de: string, en: string) => issues.push({ level: 'error', code, message: t(locale, de, en) });
  const warn = (code: string, de: string, en: string) => issues.push({ level: 'warning', code, message: t(locale, de, en) });
  const long = (v: FigureLabel | undefined, max: number) => typeof v === 'string' && v.length > max;
  switch (p.scene) {
    case 'tape': {
      if (p.rows.some((r) => r.parts.some((x) => long(x.text, 14)))) warn('visual.labels', 'Text in einem Streifenteil: höchstens 14 Zeichen.', 'Text inside a bar part: at most 14 characters.');
      const drawn = p.rows.map((r) => r.parts.reduce((s, x) => s + x.n, 0));
      if (drawn.some((n) => n > 24)) warn('visual.dense', 'Mehr als 24 Teile in einer Reihe werden nicht gezeichnet.', 'More than 24 parts in a row are not drawn.');
      if (p.rows.some((r, i) => r.braces.some((b) => b.from > b.to || b.to >= drawn[i]))) err('figure.tape', 'Eine Klammer reicht über die Teile hinaus.', 'A brace reaches past the parts.');
      if (p.rows.some((r) => r.braces.some((b) => long(b.label, 14)))) warn('visual.labels', 'Text an einer Klammer: höchstens 14 Zeichen.', 'Brace text: at most 14 characters.');
      if (p.rows.some((r) => long(r.label, 12))) warn('visual.labels', 'Zeilenname im Streifenmodell: höchstens 12 Zeichen.', 'Row name of a bar model: at most 12 characters.');
      break;
    }
    case 'dots':
      if (!p.groups && !(p.rows && p.cols)) err('figure.dots', 'dots braucht groups oder rows und cols.', 'dots needs groups or rows and cols.');
      if (p.groups && (p.rows || p.cols)) err('figure.dots', 'dots: entweder groups oder rows/cols.', 'dots: either groups or rows/cols.');
      if (p.marked !== undefined && p.rows && p.cols && p.marked > p.rows * p.cols) err('figure.dots', 'marked ist größer als das Feld.', 'marked exceeds the array.');
      if (p.groups && p.groups.reduce((s, g) => s + g.n, 0) > 100) warn('visual.dense', 'Mehr als 100 Dinge sind auf dem Handy nicht zählbar.', 'More than 100 things cannot be counted on a phone.');
      break;
    case 'pie':
      if (p.slices.reduce((s, x) => s + x.value, 0) <= 0) err('figure.pie', 'Die Anteile ergeben zusammen 0.', 'The slices add up to 0.');
      if (p.slices.some((s) => long(s.label, 18))) warn('visual.labels', 'Beschriftung eines Anteils: höchstens 18 Zeichen.', 'Slice label: at most 18 characters.');
      break;
    case 'shapes':
      for (const it of p.items) {
        const flat = ['circle', 'square', 'sphere', 'cube'].includes(it.shape);
        if (flat && it.h !== undefined && it.h !== it.w) warn('figure.shape', `${it.shape}: h wird ignoriert (Breite = Höhe).`, `${it.shape}: h is ignored (width = height).`);
        if (it.legs && (it.legs[0] + it.legs[1] <= it.w || Math.abs(it.legs[0] - it.legs[1]) >= it.w)) err('figure.shapes', `Aus den Seiten ${it.w}, ${it.legs[0]} und ${it.legs[1]} lässt sich kein Dreieck bauen.`, `Sides ${it.w}, ${it.legs[0]} and ${it.legs[1]} do not make a triangle.`);
        if (it.corners && (it.shape !== 'polygon' || it.corners.length !== (it.sides ?? 6))) err('figure.shapes', 'corners: nur bei polygon, ein Eintrag je Ecke.', 'corners: polygon only, one entry per corner.');
        if (it.labels.ext !== undefined && it.shape !== 'triangle') warn('figure.shape', `${it.shape}: ext (Außenwinkel) gilt nur für triangle.`, `${it.shape}: ext (exterior angle) only applies to triangle.`);
        if ((it.legs || it.apex !== undefined) && it.shape !== 'triangle') warn('figure.shape', `${it.shape}: legs und apex gelten nur für triangle.`, `${it.shape}: legs and apex only apply to triangle.`);
        if (it.legs && it.h !== undefined) warn('figure.shape', 'triangle: h wird aus legs berechnet und ignoriert.', 'triangle: h is computed from legs and ignored.');
        if (Object.values(it.labels).some((v) => long(v as FigureLabel, 14))) warn('visual.labels', 'Maßangaben an Formen: höchstens 14 Zeichen.', 'Dimension labels: at most 14 characters.');
      }
      if (p.items.reduce((s, it) => s + it.n, 0) > 6) warn('visual.dense', 'Mehr als 6 Formen nebeneinander werden auf dem Handy zu klein.', 'More than 6 shapes side by side get too small on phones.');
      break;
    case 'table': {
      const cols = p.head?.length ?? p.rows[0].length;
      if (p.rows.some((r) => r.length !== cols)) err('figure.table', 'Alle Zeilen der Tabelle brauchen gleich viele Spalten.', 'Every table row needs the same number of columns.');
      if (p.marked.some(([r, c]) => r >= p.rows.length || c >= cols) || p.markedRows.some((r) => r >= p.rows.length) || p.markedCols.some((c) => c >= cols)) err('figure.table', 'Markierung außerhalb der Tabelle.', 'Mark outside the table.');
      // a phone has room for 7–8 columns of 4 characters (−128 in a bit table) or 9–10 columns of 3
      const most = cols > 8 ? 3 : cols > 6 ? 4 : cols > 3 ? 14 : 24;
      if ([...(p.head ?? []), ...p.rows.flat()].some((c) => long(c, most))) warn('visual.labels', cols > 6 ? `${cols} Spalten passen aufs Handy nur mit kurzen Einträgen (höchstens ${most} Zeichen).` : 'Zelltext zu lang für die Spaltenzahl.', cols > 6 ? `${cols} columns fit a phone only with short entries (${most} characters at most).` : 'Cell text too long for this many columns.');
      break;
    }
    case 'cells':
      if ([...p.marked, ...p.dim, ...p.pointers.map((q) => q.at)].some((i) => i >= p.items.length)) err('figure.cells', 'Markierung oder Zeiger außerhalb der Felder.', 'Mark or pointer outside the cells.');
      if (p.items.some((c) => long(c, p.layout === 'stack' ? 24 : p.items.length > 8 ? 3 : 8))) warn('visual.labels', 'Feldinhalt zu lang.', 'Cell content too long.');
      break;
    case 'nodes': {
      const ids = new Set(p.nodes.map((n) => n.id));
      if (ids.size !== p.nodes.length) err('figure.nodes', 'Knoten-IDs müssen eindeutig sein.', 'Node ids must be unique.');
      if (p.edges.some((e) => !ids.has(e.from) || !ids.has(e.to))) err('figure.nodes', 'Eine Kante verweist auf einen unbekannten Knoten.', 'An edge refers to an unknown node.');
      if (p.layout === 'graph' && p.nodes.some((n) => n.x === undefined || n.y === undefined)) err('figure.nodes', 'layout: graph braucht x und y für jeden Knoten.', 'layout: graph needs x and y for every node.');
      if (p.layout === 'tree' && !p.edges.length) err('figure.nodes', 'Ein Baum braucht Kanten.', 'A tree needs edges.');
      if (p.nodes.some((n) => long(n.label, 22) || long(n.sub, 26))) warn('visual.labels', 'Knotentext: höchstens 22 Zeichen (Unterzeile 26).', 'Node text: at most 22 characters (sub line 26).');
      if (p.layout === 'tree' && nodeLayers(p).some((l) => l.length > 5)) warn('visual.dense', 'Mehr als 5 Knoten in einer Baumebene sind auf dem Handy zu eng.', 'More than 5 nodes in one tree level are too tight on phones.');
      break;
    }
    case 'scale':
      if (p.max <= p.min) err('figure.scale', 'max muss größer als min sein.', 'max must exceed min.');
      if (p.marks.some((m) => m.at < p.min || m.at > p.max) || p.ranges.some((r) => r.from < p.min || r.to > p.max || r.to <= r.from)) err('figure.scale', 'Marke oder Bereich außerhalb der Skala.', 'Mark or range outside the scale.');
      if (p.step && (p.max - p.min) / p.step > 24) warn('visual.dense', 'Mehr als 24 Teilstriche.', 'More than 24 ticks.');
      if (p.vertical && p.jumps.some((j) => j.side === 'below')) warn('figure.scale', 'side: below gilt nur für waagerechte Skalen.', 'side: below only applies to horizontal scales.');
      // `ends` names the ends in words (sauer … basisch); a number there repeats the end tick
      if (p.ends && p.numbers !== 'none' && p.ends.some((e) => /^[−-]?\d/.test(figureText(e, locale)))) warn('figure.scale', 'ends steht für Wörter an den Enden (kalt … heiß); die Zahlen an den Enden zeichnet die Skala schon.', 'ends names the ends in words (cold … hot); the scale already draws the end numbers.');
      if (p.jumps.some((j) => j.from < p.min || j.from > p.max || j.to < p.min || j.to > p.max || j.from === j.to)) err('figure.scale', 'Ein Sprung liegt außerhalb der Skala oder springt nicht.', 'A hop lies outside the scale or goes nowhere.');
      if (p.jumps.some((j) => long(j.label, 8))) warn('visual.labels', 'Beschriftung eines Sprungs: höchstens 8 Zeichen.', 'Hop label: at most 8 characters.');
      if (p.denominator && p.numbers === 'pow10') err('figure.scale', 'denominator und numbers: pow10 schließen sich aus.', 'denominator and numbers: pow10 exclude each other.');
      break;
    case 'circuit':
      if (p.parts.filter((x) => 'parallel' in x).length > 2) warn('visual.dense', 'Mehr als zwei Parallelblöcke sind auf dem Handy zu eng.', 'More than two parallel blocks are too tight on phones.');
      break;
    case 'atom':
      if (p.shells.reduce((s, n) => s + n, 0) > 60) warn('visual.dense', 'Über 60 Elektronen lassen sich nicht mehr zählen.', 'More than 60 electrons cannot be counted.');
      break;
    case 'molecule': {
      const m = moleculeOf(p);
      if (!m) err('figure.molecule', `molecule braucht formula (${MOLECULE_NAMES.join(', ')}) oder atoms.`, `molecule needs formula (${MOLECULE_NAMES.join(', ')}) or atoms.`);
      else if (m.bonds.some(([i, j]) => i >= m.atoms.length || j >= m.atoms.length || i === j)) err('figure.molecule', 'Eine Bindung verweist auf ein unbekanntes Atom.', 'A bond refers to an unknown atom.');
      break;
    }
    case 'plot': {
      if (p.x[1] <= p.x[0] || p.y[1] <= p.y[0]) err('figure.plot', 'Achsenbereich: [min, max] mit min < max.', 'Axis range: [min, max] with min < max.');
      for (const f of [...p.fns, ...p.areas]) {
        const syntax = checkSyntax(f.expr);
        if (syntax) err('figure.plot', `Kurve »${f.expr}«: ${syntax}`, `Curve "${f.expr}": ${syntax}`);
        else {
          try {
            const mid = plotValue(f.expr, (p.x[0] + p.x[1]) / 2);
            const a = plotValue(f.expr, p.x[0] + (p.x[1] - p.x[0]) * 0.25);
            if (Number.isNaN(mid) && Number.isNaN(a)) err('figure.plot', `Kurve »${f.expr}« ergibt keine Zahl.`, `Curve "${f.expr}" yields no number.`);
          } catch (e) {
            err('figure.plot', `Kurve »${f.expr}«: ${(e as Error).message}`, `Curve "${f.expr}": ${(e as Error).message}`);
          }
        }
      }
      if (p.points.some((q) => q.x < p.x[0] || q.x > p.x[1] || q.y < p.y[0] || q.y > p.y[1])) warn('figure.plot', 'Ein Punkt liegt außerhalb des Achsenbereichs.', 'A point lies outside the axis range.');
      if (p.circles.some((c) => long(c.label, 14))) warn('visual.labels', 'Name eines Kreises: höchstens 14 Zeichen.', 'Name of a ring: at most 14 characters.');
      break;
    }
    case 'code': {
      const lines = p.code.replace(/\n+$/, '').split('\n');
      if (lines.length > 14) warn('visual.dense', 'Mehr als 14 Zeilen Code passen nicht auf einen Handy-Screen.', 'More than 14 lines of code do not fit a phone screen.');
      if (lines.some((l) => l.length > 44)) warn('visual.labels', 'Codezeilen über 44 Zeichen laufen auf dem Handy aus dem Bild.', 'Code lines over 44 characters overflow on phones.');
      if (p.marked.some((n) => n > lines.length)) err('figure.code', 'Markierte Zeile gibt es nicht.', 'Marked line does not exist.');
      break;
    }
    case 'icons':
      if (p.items.reduce((s, i) => s + i.n, 0) > 24) warn('visual.dense', 'Mehr als 24 Symbole werden zu klein.', 'More than 24 icons get too small.');
      if (p.items.some((i) => long(i.label, 18))) warn('visual.labels', 'Beschriftung eines Symbols: höchstens 18 Zeichen.', 'Icon label: at most 18 characters.');
      break;
    case 'bars':
      if (p.items.some((i) => long(i.label, 16))) warn('visual.labels', 'Balkenname: höchstens 16 Zeichen.', 'Bar name: at most 16 characters.');
      if (p.max !== undefined && p.items.some((i) => barTotal(i) > p.max!)) err('figure.bars', 'Ein Wert ist größer als max.', 'A value exceeds max.');
      if (p.items.some((i) => i.parts && i.value !== undefined)) warn('figure.bars', 'Ein gestapelter Balken braucht kein value – seine Länge ist die Summe der Teile.', 'A stacked bar needs no value – its length is the sum of its parts.');
      if (p.items.some((i) => i.parts?.some((q) => long(q.label, 14)))) warn('visual.labels', 'Name eines Balkenteils: höchstens 14 Zeichen.', 'Name of a bar part: at most 14 characters.');
      if (p.start !== undefined && p.items.some((i) => barTotal(i) < p.start!)) err('figure.bars', 'Ein Wert liegt unter dem Achsenbeginn `start`.', 'A value lies below the axis start `start`.');
      break;
    case 'pendulum':
      if (Object.values(p.labels).some((v) => long(v, 16))) warn('visual.labels', 'Wort an einer Pendelstellung: höchstens 16 Zeichen.', 'Word at a pendulum position: at most 16 characters.');
      break;
    case 'lens': {
      if (Object.values(p.labels).some((v) => long(v, 12))) warn('visual.labels', 'Beschriftung an der Linse: höchstens 12 Zeichen.', 'Label at the lens: at most 12 characters.');
      const { b } = lensImage(p);
      if (p.image && Number.isFinite(b) && Math.abs(b) > 6 * Math.max(p.object, p.f)) warn('figure.lens', 'Das Bild liegt so weit weg, dass es nicht ins Bild passt – es wird weggelassen.', 'The image is too far away to fit – it is left out.');
      break;
    }
    case 'ray':
      if (Object.values(p.labels).some((v) => long(v, 10)) || p.media?.some((v) => long(v, 14))) warn('visual.labels', 'Winkel höchstens 10, Stoffnamen höchstens 14 Zeichen.', 'Angles at most 10, media names at most 14 characters.');
      if (p.kind === 'reflect' && (p.out !== undefined || p.n !== undefined)) warn('figure.ray', 'Ein Spiegel braucht weder `out` noch `n`.', 'A mirror needs neither `out` nor `n`.');
      break;
    case 'motion':
      if (p.rows.some((r) => r.bodies.some((b) => long(b.label, 8) || long(b.vLabel, 10)))) warn('visual.labels', 'Körper höchstens 8 Zeichen (»2 kg«), Geschwindigkeit höchstens 10 (»3 m/s«).', 'Bodies at most 8 characters ("2 kg"), velocities at most 10 ("3 m/s").');
      if (p.rows.some((r) => r.spring && r.bodies.length < 2)) warn('figure.motion', 'Eine Feder braucht zwei Körper.', 'A spring needs two bodies.');
      break;
    case 'orbit':
      if ([p.velocity, p.force, p.radius, p.center.label, p.body.label].some((v) => long(v, 14))) warn('visual.labels', 'Beschriftung an der Kreisbahn: höchstens 14 Zeichen.', 'Label on the circular path: at most 14 characters.');
      break;
    case 'cell': {
      const has = CELL_PARTS[p.kind] as readonly string[];
      const missing = [...Object.keys(p.labels), ...(p.marked ? [p.marked] : [])].filter((k) => !has.includes(k));
      if (missing.length) err('figure.cell', `Diese Zelle hat kein(e) ${missing.join(', ')} (vorhanden: ${has.join(', ')}).`, `This cell has no ${missing.join(', ')} (it has: ${has.join(', ')}).`);
      if (Object.values(p.labels).some((v) => long(v, 14))) warn('visual.labels', 'Beschriftung an der Zelle: höchstens 14 Zeichen.', 'Label at the cell: at most 14 characters.');
      if (Object.keys(p.labels).length > 8) warn('visual.labels', 'Mehr als 8 Beschriftungen passen nicht neben die Zelle.', 'More than 8 labels do not fit beside the cell.');
      break;
    }
    case 'column': {
      const width = Math.max(...p.rows.map((r) => columnDigits(r, 'en').length), p.result !== undefined ? columnDigits(p.result, 'en').length : 0, p.carry?.length ?? 0);
      if ((p.places?.length ?? 0) > width) err('figure.column', 'Mehr Spaltenköpfe (places) als Spalten.', 'More column heads (places) than columns.');
      if (p.marked.some((c) => c >= width)) err('figure.column', 'Markierte Spalte gibt es nicht (gezählt von rechts, 0 = Einer).', 'Marked column does not exist (counted from the right, 0 = ones).');
      if (p.dropped && (p.result === undefined || p.dropped >= columnDigits(p.result, 'en').trim().length)) err('figure.column', 'dropped streicht vordere Ziffern des Ergebnisses – es muss mehr Ziffern haben.', 'dropped strikes leading digits of the result – it needs more digits.');
      if (width > 12) warn('visual.labels', 'Mehr als 12 Stellen passen nicht aufs Handy.', 'More than 12 places do not fit a phone.');
      if (p.places?.some((x) => long(x, 3))) warn('visual.labels', 'Spaltenkopf: höchstens 3 Zeichen.', 'Column head: at most 3 characters.');
      break;
    }
    case 'gates': {
      const ids = [...p.inputs.map((x) => x.id), ...p.gates.map((x) => x.id)];
      if (new Set(ids).size !== ids.length) err('figure.gates', 'Jede id (Eingang oder Gatter) darf nur einmal vorkommen.', 'Every id (input or gate) must be unique.');
      if (p.gates.some((g) => g.in.some((x) => !ids.includes(x) || x === g.id))) err('figure.gates', 'Ein Gatter hat einen Eingang (in), den es nicht gibt.', 'A gate has an input (in) that does not exist.');
      if (p.gates.some((g) => (g.kind === 'not') !== (g.in.length === 1))) err('figure.gates', 'NICHT hat genau einen Eingang, die anderen Gatter zwei oder drei.', 'NOT has exactly one input, the other gates two or three.');
      if (p.outputs.some((o) => !ids.includes(o.from))) err('figure.gates', 'Ein Ausgang hängt an einer id, die es nicht gibt.', 'An output hangs on an id that does not exist.');
      if (p.ask.some((x) => !ids.includes(x))) err('figure.gates', 'ask nennt eine id, die es nicht gibt.', 'ask names an id that does not exist.');
      if (p.gates.some((g) => !p.gates.some((h) => h.in.includes(g.id)) && !p.outputs.some((o) => o.from === g.id))) warn('figure.gates', 'Ein Gatter führt nirgendwohin (kein Gatter, kein Ausgang).', 'A gate leads nowhere (no gate, no output).');
      if ([...p.inputs, ...p.outputs].some((x) => long(x.label, 6))) warn('visual.labels', 'Name eines Ein- oder Ausgangs: höchstens 6 Zeichen.', 'Name of an input or output: at most 6 characters.');
      if (p.gates.some((g) => long(g.label, 10))) warn('visual.labels', 'Name über einem Gatter: höchstens 10 Zeichen.', 'Name above a gate: at most 10 characters.');
      break;
    }
    case 'opamp':
    case 'transistor': {
      const has: readonly string[] = p.scene === 'opamp' ? OPAMP_PARTS_OF[p.kind] : TRANSISTOR_PARTS_OF[p.kind];
      const extra = Object.keys(p.labels).filter((k) => !has.includes(k));
      if (extra.length) err(`figure.${p.scene}`, `Diese Schaltung hat kein ${extra.join(', ')} (vorhanden: ${has.join(', ')}).`, `This circuit has no ${extra.join(', ')} (it has: ${has.join(', ')}).`);
      if (Object.values(p.labels).some((v) => long(v as FigureLabel, 12))) warn('visual.labels', 'Beschriftung an einem Bauteil: höchstens 12 Zeichen.', 'Label at a part: at most 12 characters.');
      if (p.scene === 'transistor' && p.on !== undefined && p.kind !== 'switch') warn('figure.transistor', 'on gilt nur für kind: switch.', 'on applies to kind: switch only.');
      if (p.scene === 'transistor' && p.input !== undefined && p.kind !== 'cmos') warn('figure.transistor', 'input gilt nur für kind: cmos.', 'input applies to kind: cmos only.');
      break;
    }
    case 'clock':
      if (p.sep !== undefined && p.clocks.length < 2) warn('figure.clock', 'sep steht zwischen zwei Uhren – hier gibt es nur eine.', 'sep stands between two clocks – there is only one.');
      if (p.clocks.some((c) => long(c.label, 14))) warn('visual.labels', 'Name unter einer Uhr: höchstens 14 Zeichen.', 'Name under a clock: at most 14 characters.');
      if (p.sep !== undefined && p.clocks.length === 3 && p.sep.length > 3) warn('visual.labels', 'Bei drei Uhren ist zwischen ihnen nur Platz für 3 Zeichen (→, ?).', 'With three clocks there is room for 3 characters between them (→, ?).');
      break;
    case 'net':
      if (p.labels && p.labels.length !== p.layers.length) err('figure.net', 'labels: eine Beschriftung je Schicht.', 'labels: one label per layer.');
      if (p.marked.some(([l, i]) => l >= p.layers.length || i >= p.layers[l])) err('figure.net', 'Markiertes Neuron gibt es nicht.', 'Marked neuron does not exist.');
      break;
    case 'fractions':
      if (p.items.some((it) => it.shaded > it.parts)) err('figure.fractions', 'Mehr gefärbte Teile als Teile.', 'More shaded parts than parts.');
      if (p.items.some((it) => it.shape === 'circle' && it.parts > 16)) warn('visual.dense', 'Ein Kreis mit mehr als 16 Teilen ist nicht mehr lesbar – nimm shape: bar.', 'A circle with more than 16 parts is unreadable – use shape: bar.');
      if (p.items.some((it) => long(it.label, 12))) warn('visual.labels', 'Beschriftung eines Bruchbilds: höchstens 12 Zeichen.', 'Fraction picture label: at most 12 characters.');
      break;
    case 'area': {
      const inside = ([r, c]: [number, number]) => r < p.rows.length && c < p.cols.length;
      if (p.cells && (p.cells.length !== p.rows.length || p.cells.some((r) => r.length !== p.cols.length))) err('figure.area', 'cells braucht so viele Zeilen und Spalten wie rows und cols.', 'cells needs as many rows and columns as rows and cols.');
      if (![...p.marked, ...p.cut].every(inside) || p.markedRows.some((r) => r >= p.rows.length) || p.markedCols.some((c) => c >= p.cols.length)) err('figure.area', 'Markierung außerhalb des Rechtecks.', 'Mark outside the rectangle.');
      const lim = p.cols.length > 4 ? 6 : 10;
      if (long(p.total?.cols, 10) || long(p.total?.rows, 8)) warn('visual.labels', 'Gesamtlänge im Flächenmodell: höchstens 10 (Spalten) bzw. 8 Zeichen (Zeilen).', 'Area model total: at most 10 (columns) or 8 characters (rows).');
      if ([...p.cols, ...p.rows].some((x) => long(x.label, lim)) || (p.cells ?? []).flat().some((c) => long(c, lim))) warn('visual.labels', `Einträge im Flächenmodell: höchstens ${lim} Zeichen.`, `Area model entries: at most ${lim} characters.`);
      break;
    }
    case 'blocks':
      if (p.groups.reduce((s, g) => s + g.hundreds + g.tens + g.ones, 0) > 45) warn('visual.dense', 'Mehr als 45 Blöcke lassen sich nicht mehr zählen.', 'More than 45 blocks cannot be counted.');
      if (p.groups.reduce((s, g) => s + g.hundreds, 0) > 9) warn('visual.dense', 'Mehr als 9 Hunderterplatten passen nicht aufs Handy.', 'More than 9 hundred flats do not fit a phone.');
      break;
    case 'angles':
      if (p.arcs.some((a) => a.from >= p.rays.length || a.to >= p.rays.length || a.from === a.to)) err('figure.angles', 'Ein Bogen braucht zwei verschiedene vorhandene Strahlen.', 'An arc needs two different existing rays.');
      if (p.names && p.names.length !== p.rays.length) err('figure.angles', 'names braucht einen Namen pro Strahl.', 'names needs one name per ray.');
      if (p.arcs.some((a) => long(a.label, 8))) warn('visual.labels', 'Winkelbeschriftung: höchstens 8 Zeichen.', 'Angle label: at most 8 characters.');
      break;
    case 'lever':
      if (p.pivot > p.length || [...p.loads, ...p.forces, ...p.arms].some((x) => x.at > p.length)) err('figure.lever', 'Drehpunkt, Last oder Arm liegt nicht auf dem Balken.', 'Pivot, load or arm is not on the beam.');
      if ([...p.loads, ...p.forces].some((x) => long(x.label, 10)) || p.arms.some((a) => long(a.label, 10)) || long(p.pivotLabel, 12)) warn('visual.labels', 'Beschriftung am Hebel: höchstens 10 Zeichen.', 'Lever label: at most 10 characters.');
      break;
    case 'venn': {
      const keys = p.regions.map((r) => [...new Set(r.in)].sort().join(''));
      if (p.regions.some((r) => r.in.some((i) => i >= p.sets.length))) err('figure.venn', 'Ein Bereich nennt eine Menge, die es nicht gibt.', 'A region names a set that does not exist.');
      if (new Set(keys).size !== keys.length) err('figure.venn', 'Ein Bereich steht doppelt.', 'A region appears twice.');
      if (p.regions.some((r) => long(r.label, 10))) warn('visual.labels', 'Eintrag in einem Bereich: höchstens 10 Zeichen.', 'Region entry: at most 10 characters.');
      if (p.sets.some((x) => long(x.label, 18))) warn('visual.labels', 'Name einer Menge: höchstens 18 Zeichen.', 'Set name: at most 18 characters.');
      break;
    }
    case 'beaker':
      if (p.vessels.some((v) => v.layers.some((q, i) => i > 0 && q.level <= v.layers[i - 1].level))) err('figure.beaker', 'Schichten von unten nach oben: jede reicht höher als die darunter.', 'Layers from the bottom up: each reaches higher than the one below.');
      if (p.vessels.some((v) => v.layers.some((q) => long(q.label, 10)))) warn('visual.labels', 'Name einer Schicht: höchstens 10 Zeichen.', 'Layer name: at most 10 characters.');
      break;
    case 'cards':
    case 'coins':
    case 'dice':
    case 'urn':
    case 'forces':
    case 'formula':
    case 'chat':
      break;
  }
  return issues;
}

export const figureWidget: WidgetDefinition<FigureParams, FigureState, never> = {
  kind: 'figure',
  title: { de: 'Bild zur Aufgabe', en: 'Figure' },
  params: Params as unknown as z.ZodType<FigureParams>,
  interactive: false,
  init: () => ({}),
  applyAction: (s) => s,
  actions: () => [],
  describe: (_s, p, locale) => {
    const text = describeFigure(p, locale);
    // scenes whose description does not name the caption itself
    const caption = ['tape', 'nodes', 'scale', 'code', 'table', 'plot', 'bars'].includes(p.scene) ? (p as { caption?: FigureLabel }).caption : undefined;
    return caption !== undefined ? `${text} ${figureText(caption, locale)}` : text;
  },
  validateState: () => [],
  lint: (p, _a, locale) => lintFigure(p, locale),
};
