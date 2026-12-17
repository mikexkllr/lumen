/**
 * Biology scenes of the figure widget: the cell as in the textbook. Same rules as FigureSvg.tsx: one
 * coordinate width (320), colours from the tone classes, words beside the drawing joined by lines.
 */
import { figureText, type CellPart, type FigureLabel, type FigureOf, type FigureScene } from '@lumen/engine';
import type { ReactNode } from 'react';
import { Svg } from './FigureSvg.tsx';
import { svgText } from './svgText.tsx';

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };
const VW = 320;
const CX = 160;
/** Height of the drawing and the centre line of the cell, per kind (a bacterium is a short rod). */
const FRAME = { animal: [148, 74], plant: [166, 83], bacterium: [112, 46] } as const;

/** A smooth closed outline around (cx, cy): an ellipse with a gentle wobble, as a cell looks under the microscope. */
function blob(cx: number, cy: number, rx: number, ry: number): string {
  const pts = Array.from({ length: 64 }, (_u, i) => {
    const t = (i / 64) * Math.PI * 2;
    const k = 1 + 0.045 * Math.sin(3 * t + 0.6) + 0.03 * Math.cos(5 * t);
    return `${(cx + Math.cos(t) * rx * k).toFixed(1)},${(cy + Math.sin(t) * ry * k).toFixed(1)}`;
  });
  return `M${pts.join(' L')} Z`;
}

/** A wavy line from (x1, y) to (x2, y): a flagellum. */
function wave(x1: number, x2: number, y: number, amp: number, n: number): string {
  const step = (x2 - x1) / (n * 2);
  let d = `M${x1} ${y}`;
  for (let i = 0; i < n * 2; i++) d += ` q${step / 2} ${i % 2 ? amp * 2 : -amp * 2} ${step} 0`;
  return d;
}

/** Folded inner membrane of a mitochondrion: a zig-zag inside an ellipse of half-length `rx`. */
function cristae(rx: number, ry: number): string {
  const n = 5;
  const pts = Array.from({ length: n + 1 }, (_u, i) => `${(-rx * 0.75 + (i * 1.5 * rx) / n).toFixed(1)},${(i % 2 ? ry * 0.55 : -ry * 0.55).toFixed(1)}`);
  return `M${pts.join(' L')}`;
}

const RIBOSOMES: Record<'animal' | 'plant' | 'bacterium', [number, number][]> = {
  animal: [[30, -20], [44, -8], [-50, -10], [-30, 40], [10, 44], [24, 34], [-14, -44], [50, 10], [-56, 14], [36, 48]],
  plant: [[-44, -6], [-36, 4], [-48, 18], [-20, 62], [26, 64], [-50, -58], [34, -60]],
  bacterium: [[-50, -12], [-46, 14], [10, 16], [30, 10], [14, -22], [-8, 22]],
};

/** The cell drawing; returns the anchor point each part's label line ends at. */
function drawCell(kind: 'animal' | 'plant' | 'bacterium', CY: number): { body: ReactNode; anchors: Partial<Record<CellPart, [number, number]>> } {
  const dots = RIBOSOMES[kind].map(([x, y], i) => <circle key={`r${i}`} cx={CX + x} cy={CY + y} r={1.9} fill="var(--tone)" className="t-c" />);
  if (kind === 'animal') {
    const mito = (x: number, y: number, rot: number, key: string) => (
      <g key={key} className="t-bad" transform={`translate(${x} ${y}) rotate(${rot})`}>
        <ellipse rx={14} ry={6.5} fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.6} />
        <path d={cristae(14, 6.5)} fill="none" stroke="var(--tone)" strokeWidth={1.1} strokeLinejoin="round" />
      </g>
    );
    return {
      body: (
        <>
          <path d={blob(CX, CY, 62, 64)} className="t-warn" fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={2.4} />
          {/* rough ER: folded sheets around the nucleus, studded with ribosomes */}
          <g className="t-c" fill="none" stroke="var(--tone)" strokeWidth={1.4} strokeLinecap="round">
            <path d={`M${CX + 18} ${CY - 26} q8 8 6 18 q-2 10 -10 18`} />
            <path d={`M${CX + 25} ${CY - 30} q10 10 8 22 q-2 12 -12 22`} />
          </g>
          <g className="t-d">
            <circle cx={CX - 8} cy={CY - 4} r={21} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={2} />
            <circle cx={CX - 12} cy={CY - 7} r={6.5} fill="var(--tone)" opacity={0.7} />
          </g>
          {/* Golgi: a stack of curved sacs */}
          <g className="t-b" fill="none" stroke="var(--tone)" strokeWidth={2.2} strokeLinecap="round">
            {[0, 5, 10].map((d) => <path key={d} d={`M${CX + 8 + d * 0.3} ${CY - 46 + d} q12 -6 24 0`} />)}
          </g>
          {mito(CX + 34, CY + 30, 28, 'm1')}
          {mito(CX - 38, CY + 28, -22, 'm2')}
          {dots}
        </>
      ),
      anchors: { membrane: [CX - 59, CY - 22], cytoplasm: [CX - 4, CY + 44], nucleus: [CX - 8, CY - 4], mitochondrion: [CX + 34, CY + 30], ribosome: [CX + 50, CY + 10], er: [CX + 30, CY - 12], golgi: [CX + 20, CY - 40] },
    };
  }
  if (kind === 'plant') {
    const chloro = (x: number, y: number, rot: number, key: string) => (
      <g key={key} className="t-ok" transform={`translate(${x} ${y}) rotate(${rot})`}>
        <ellipse rx={11} ry={6} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.5} />
        {[-4, 0, 4].map((dx) => <path key={dx} d={`M${dx - 1.5} -3 v6`} stroke="var(--tone)" strokeWidth={1.6} strokeLinecap="round" />)}
      </g>
    );
    return {
      body: (
        <>
          <rect x={CX - 62} y={CY - 76} width={124} height={152} rx={7} className="t-ok" fill="none" stroke="var(--tone)" strokeWidth={6} opacity={0.6} />
          <rect x={CX - 56} y={CY - 70} width={112} height={140} rx={4} className="t-warn" fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.6} />
          <rect x={CX - 24} y={CY - 52} width={70} height={108} rx={16} className="t-e" fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.6} />
          <g className="t-d">
            <circle cx={CX - 36} cy={CY - 36} r={14} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={2} />
            <circle cx={CX - 39} cy={CY - 38} r={4.5} fill="var(--tone)" opacity={0.7} />
          </g>
          <g className="t-c" fill="none" stroke="var(--tone)" strokeWidth={1.3} strokeLinecap="round">
            <path d={`M${CX - 50} ${CY - 14} q10 -4 20 2`} />
            <path d={`M${CX - 51} ${CY - 8} q11 -4 22 2`} />
          </g>
          {chloro(CX + 34, CY - 62, 0, 'c1')}
          {chloro(CX - 44, CY + 40, 80, 'c2')}
          {chloro(CX + 50, CY + 62, -20, 'c3')}
          {chloro(CX - 12, CY + 64, 8, 'c4')}
          {chloro(CX - 6, CY - 62, -6, 'c5')}
          <g className="t-bad" transform={`translate(${CX - 40} ${CY + 10}) rotate(70)`}>
            <ellipse rx={11} ry={5.5} fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.5} />
            <path d={cristae(11, 5.5)} fill="none" stroke="var(--tone)" strokeWidth={1} />
          </g>
          {dots}
        </>
      ),
      anchors: { wall: [CX + 62, CY - 30], membrane: [CX + 56, CY + 30], cytoplasm: [CX - 46, CY - 60], nucleus: [CX - 36, CY - 36], vacuole: [CX + 14, CY + 6], chloroplast: [CX + 34, CY - 62], mitochondrion: [CX - 40, CY + 10], ribosome: [CX - 48, CY + 18], er: [CX - 40, CY - 11] },
    };
  }
  // bacterium: a rod with wall and membrane, a loop of DNA, a plasmid, ribosomes and a flagellum that trails
  // down to the right, below the words on that side
  const bx0 = CX - 62;
  const bx1 = CX + 46;
  const fl = [bx1 - 4, CY + 14] as const;
  return {
    body: (
      <>
        <g transform={`translate(${fl[0]} ${fl[1]}) rotate(65)`}>
          <path d={wave(0, 44, 0, 4, 2)} fill="none" stroke="var(--ink-2)" strokeWidth={1.8} strokeLinecap="round" />
        </g>
        <rect x={bx0} y={CY - 32} width={bx1 - bx0} height={64} rx={32} className="t-c" fill="none" stroke="var(--tone)" strokeWidth={5} opacity={0.65} />
        <rect x={bx0 + 5} y={CY - 27} width={bx1 - bx0 - 10} height={54} rx={27} className="t-warn" fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.5} />
        <path
          className="t-d"
          d={`M${CX - 34} ${CY - 6} c6 -12 18 -10 20 -2 c2 7 -9 5 -5 12 c4 7 15 2 13 -6 c-2 -7 7 -8 8 -1 c1 9 -9 17 -21 14 c-10 -3 -21 -5 -15 -17 Z`}
          fill="none"
          stroke="var(--tone)"
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <circle cx={CX + 24} cy={CY - 10} r={6} className="t-d" fill="none" stroke="var(--tone)" strokeWidth={1.6} />
        {dots}
      </>
    ),
    anchors: {
      wall: [bx0 + 8, CY - 21],
      membrane: [bx0 + 12, CY + 18],
      cytoplasm: [CX - 52, CY + 2],
      dna: [CX - 34, CY - 6],
      plasmid: [CX + 24, CY - 16],
      ribosome: [CX + 30, CY + 10],
      // a point on the flagellum, a third of the way along
      flagellum: [fl[0] + 22 * Math.cos(65 * Math.PI / 180), fl[1] + 22 * Math.sin(65 * Math.PI / 180)],
    },
  };
}

/** A textbook cell – animal, plant or bacterium – with words beside it joined to their parts by lines. */
export function CellScene({ p, locale }: SceneProps<'cell'>) {
  const [H, cy] = FRAME[p.kind];
  const { body, anchors } = drawCell(p.kind, cy);
  const T = (v: FigureLabel) => figureText(v, locale);
  const labels = (Object.entries(p.labels) as [CellPart, FigureLabel][]).filter(([k]) => anchors[k]);
  // words go to the side their part is on, top to bottom in the order of the parts, at least 16 apart
  const sides = { left: [] as { k: CellPart; v: string; y: number }[], right: [] as { k: CellPart; v: string; y: number }[] };
  for (const [k, v] of labels) sides[anchors[k]![0] < CX ? 'left' : 'right'].push({ k, v: T(v), y: anchors[k]![1] });
  for (const list of Object.values(sides)) {
    list.sort((a, b) => a.y - b.y);
    list.forEach((l, i) => (l.y = Math.max(l.y, i ? list[i - 1].y + 16 : 14)));
    const over = list.length ? list[list.length - 1].y - (H - 8) : 0;
    if (over > 0) list.forEach((l, i) => (l.y = Math.max(14 + i * 16, l.y - over)));
  }
  const ring = p.marked ? anchors[p.marked] : undefined;
  return (
    <Svg h={H + (p.caption !== undefined ? 22 : 0)}>
      {body}
      {ring && <circle cx={ring[0]} cy={ring[1]} r={17} className="t-accent" fill="none" stroke="var(--tone)" strokeWidth={2.5} strokeDasharray="5 3" />}
      {(['left', 'right'] as const).flatMap((side) =>
        sides[side].map((l) => {
          const [ax, ay] = anchors[l.k]!;
          const tx = side === 'left' ? 96 : VW - 96;
          const hot = l.k === p.marked || l.v.includes('?');
          return (
            <g key={l.k} className={hot ? 't-accent' : undefined}>
              <path d={`M${side === 'left' ? tx + 3 : tx - 3} ${l.y - 4} L${ax} ${ay}`} stroke={hot ? 'var(--tone)' : 'var(--ink-3)'} strokeWidth={1.2} fill="none" />
              <circle cx={ax} cy={ay} r={2.4} fill={hot ? 'var(--tone)' : 'var(--ink-2)'} />
              <text x={tx} y={l.y} textAnchor={side === 'left' ? 'end' : 'start'} className={`fig-halo ${hot ? 'fig-strong fig-tone' : ''}`}>{l.v}</text>
            </g>
          );
        }),
      )}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H + 14} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}
