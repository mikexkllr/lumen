/**
 * Electronics scenes of the figure widget (see packages/engine/src/widgets/figure.ts): logic gate circuits laid out
 * by depth, op-amp circuits and transistors drawn as in a textbook. Same 320 wide coordinates as the other scenes.
 */
import { figureText, gateShown, GATE_NAMES, type FigureLabel, type FigureOf, type FigureScene } from '@lumen/engine';
import type { ReactNode, SVGProps } from 'react';
import { Svg, head } from './FigureSvg.tsx';
import { svgText } from './svgText.tsx';

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };
const VW = 320;
const ink = { fill: 'none', stroke: 'var(--ink)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

/** A label with an electrical subscript: U_aus → U with »aus« set low and small. */
function Sub({ text, ...rest }: { text: string } & SVGProps<SVGTextElement>) {
  const i = text.indexOf('_');
  if (i < 1) return <text {...rest}>{text}</text>;
  return (
    <text {...rest}>
      {text.slice(0, i)}
      <tspan fontSize="0.75em" dy={3}>{text.slice(i + 1)}</tspan>
    </text>
  );
}

// ------------------------------------------------------------------ logic gates
type Gate = FigureOf<'gates'>['gates'][number];
const OR_LIKE = new Set(['or', 'nor', 'xor', 'xnor']);
const XOR_LIKE = new Set(['xor', 'xnor']);
const BUBBLE = new Set(['not', 'nand', 'nor', 'xnor']);

function gateSize(g: Gate) {
  if (g.kind === 'not') return { w: 26, h: 22 };
  return { w: 34, h: g.in.length === 3 ? 34 : 28 };
}

function GateShape({ g, cx, cy }: { g: Gate; cx: number; cy: number }) {
  const { w, h } = gateSize(g);
  const [x0, x1, y0, y1] = [cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2];
  let d: string;
  if (g.kind === 'not') d = `M${x0} ${y0} L${x1} ${cy} L${x0} ${y1} Z`;
  else if (OR_LIKE.has(g.kind)) {
    const b = XOR_LIKE.has(g.kind) ? x0 + 5 : x0;
    d = `M${b} ${y0} Q${b + w * 0.55} ${y0} ${x1} ${cy} Q${b + w * 0.55} ${y1} ${b} ${y1} Q${b + w * 0.3} ${cy} ${b} ${y0} Z`;
  } else d = `M${x0} ${y0} H${x1 - h / 2} A${h / 2} ${h / 2} 0 0 1 ${x1 - h / 2} ${y1} H${x0} Z`;
  const stroke = g.tone ? 'var(--tone)' : 'var(--ink)';
  return (
    <g className={g.tone ? `t-${g.tone}` : undefined}>
      <path d={d} fill={g.tone ? 'var(--tone-soft)' : 'var(--surface)'} stroke={stroke} strokeWidth={2} strokeLinejoin="round" />
      {XOR_LIKE.has(g.kind) && <path d={`M${x0} ${y0} Q${x0 + w * 0.3} ${cy} ${x0} ${y1}`} {...ink} stroke={stroke} />}
      {BUBBLE.has(g.kind) && <circle cx={x1 + 3.5} cy={cy} r={3.5} fill="var(--surface)" stroke={stroke} strokeWidth={2} />}
    </g>
  );
}

/** Where a wire into a gate ends at height y: the straight back of AND/NOT, the curved back of OR/XOR. */
function pinX(g: Gate, cx: number, cy: number, y: number) {
  const { w, h } = gateSize(g);
  const x0 = cx - w / 2;
  if (!OR_LIKE.has(g.kind)) return x0;
  const t = (y - (cy - h / 2)) / h;
  return x0 + 2 * t * (1 - t) * 0.3 * w;
}

type Wire = { src: string; sx: number; sy: number; tx: number; ty: number; col: number; back: boolean; out?: boolean };

export function GatesScene({ p, locale }: SceneProps<'gates'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const shown = gateShown(p);
  const gate = new Map(p.gates.map((g) => [g.id, g]));
  // everything a gate depends on, to tell feedback (a loop, an RS flip-flop) from a wire going forward
  const anc = (id: string) => {
    const out = new Set<string>();
    const todo = [...(gate.get(id)?.in ?? [])];
    while (todo.length) {
      const x = todo.pop()!;
      if (out.has(x)) continue;
      out.add(x);
      todo.push(...(gate.get(x)?.in ?? []));
    }
    return out;
  };
  const ancestors = new Map(p.gates.map((g) => [g.id, anc(g.id)]));
  const back = (from: string, g: Gate) => gate.has(from) && ancestors.get(from)!.has(g.id);
  const depth = new Map<string, number>(p.inputs.map((i) => [i.id, 0]));
  const depthOf = (id: string): number => {
    if (depth.has(id)) return depth.get(id)!;
    const g = gate.get(id)!;
    const d = 1 + Math.max(0, ...g.in.filter((x) => !back(x, g)).map(depthOf));
    depth.set(id, d);
    return d;
  };
  p.gates.forEach((g) => depthOf(g.id));
  const D = Math.max(1, ...p.gates.map((g) => depth.get(g.id)!));

  // columns: input labels | input wires … gates by depth … | outputs and their names
  const valueOf = (id: string) => (shown.has(id) ? String(shown.get(id)) : undefined);
  const asked = (id: string) => !shown.has(id) && (p.ask.includes(id) || (gate.has(id) && p.inputs.every((i) => i.value !== undefined)));
  const inW = Math.max(...p.inputs.map((i) => T(i.label).length * 7.6));
  const outText = (o: FigureOf<'gates'>['outputs'][number]) => `${T(o.label)}${valueOf(o.from) !== undefined ? ` = ${valueOf(o.from)}` : asked(o.from) ? ' = ?' : ''}`;
  const outW = Math.max(...p.outputs.map((o) => outText(o).length * 7.6));
  const lx = 6 + inW;
  const sx = lx + 6;
  const ex = VW - 10 - outW;
  const colX = (d: number) => sx + ((ex - sx) * d) / (D + 1);

  // rows: inputs evenly, each gate at the middle of what feeds it, then pushed apart so nothing touches
  const y = new Map<string, number>();
  const most = Math.max(p.inputs.length, ...Array.from({ length: D }, (_u, d) => p.gates.filter((g) => depth.get(g.id) === d + 1).length));
  const pitch = Math.min(52, Math.max(34, (most * 50) / Math.max(1, p.inputs.length)));
  p.inputs.forEach((inp, i) => y.set(inp.id, (i - (p.inputs.length - 1) / 2) * pitch));
  const spread = (items: { id: string; want: number; h: number }[], gap: number) => {
    items.sort((a, b) => a.want - b.want);
    const at: number[] = [];
    items.forEach((it, k) => at.push(k ? Math.max(it.want, at[k - 1] + (items[k - 1].h + it.h) / 2 + gap) : it.want));
    const shift = items.reduce((s, it, k) => s + it.want - at[k], 0) / Math.max(1, items.length);
    items.forEach((it, k) => y.set(it.id, at[k] + shift));
  };
  for (let d = 1; d <= D; d++) {
    const col = p.gates.filter((g) => depth.get(g.id) === d);
    spread(
      col.map((g) => {
        const feeds = g.in.filter((x) => !back(x, g) && y.has(x)).map((x) => y.get(x)!);
        return { id: g.id, want: feeds.length ? feeds.reduce((a, b) => a + b, 0) / feeds.length : 0, h: gateSize(g).h };
      }),
      // feedback lanes run between the gates of a column, below the name of the upper one
      col.some((g) => g.in.some((x) => back(x, g))) ? (p.names ? 46 : 34) : 18,
    );
  }
  const outY = new Map<number, number>();
  {
    const items = p.outputs.map((o, i) => ({ id: `\u0000${i}`, want: y.get(o.from) ?? 0, h: 0 }));
    spread(items, 26);
    p.outputs.forEach((_o, i) => outY.set(i, y.get(`\u0000${i}`)!));
  }

  // wires
  const outX = (id: string) => {
    const g = gate.get(id);
    if (!g) return sx;
    return colX(depth.get(id)!) + gateSize(g).w / 2 + (BUBBLE.has(g.kind) ? 7 : 0);
  };
  const wires: Wire[] = [];
  for (const g of p.gates) {
    const { h } = gateSize(g);
    const cx = colX(depth.get(g.id)!);
    const cy = y.get(g.id)!;
    const offs = g.in.length === 1 ? [0] : g.in.length === 2 ? [-h / 4, h / 4] : [-11, 0, 11];
    [...g.in].sort((a, b) => y.get(a)! - y.get(b)!).forEach((src, k) => {
      const ty = cy + offs[k];
      wires.push({ src, sx: outX(src), sy: y.get(src)!, tx: pinX(g, cx, cy, ty), ty, col: depth.get(g.id)!, back: back(src, g) });
    });
  }
  p.outputs.forEach((o, i) => wires.push({ src: o.from, sx: outX(o.from), sy: y.get(o.from)!, tx: ex, ty: outY.get(i)!, col: D + 1, back: false, out: true }));

  // feedback runs right of its gate, along a lane between the gates, and back in from the left
  const backs = wires.filter((w) => w.back);
  const route = new Map<Wire, string>();
  const turn = new Map<Wire, number>();
  backs.forEach((w, k) => {
    const out = w.sx + 8 + k * 5;
    const inn = w.tx - 10 - k * 5;
    const lane = (w.sy + w.ty) / 2 + (p.names ? 6 : 0) + (k - (backs.length - 1) / 2) * 9;
    route.set(w, `M${w.sx} ${w.sy} H${out} V${lane} H${inn} V${w.ty} H${w.tx}`);
    turn.set(w, out);
  });
  for (let c = 1; c <= D + 1; c++) {
    const into = wires.filter((w) => !w.back && w.col === c);
    const fb = backs.filter((w) => w.col === c).length;
    const left = c === 1 ? sx + 6 : colX(c - 1) + 17 + 9;
    const right = (c <= D ? colX(c) - 17 : ex) - 6 - (fb ? 8 + fb * 5 : 0);
    into.sort((a, b) => a.ty - b.ty);
    into.forEach((w, k) => {
      if (Math.abs(w.sy - w.ty) < 0.5) {
        route.set(w, `M${w.sx} ${w.sy} H${w.tx}`);
        turn.set(w, w.tx);
        return;
      }
      const mx = left + ((right - left) * (k + 1)) / (into.length + 1);
      route.set(w, `M${w.sx} ${w.sy} H${mx} V${w.ty} H${w.tx}`);
      turn.set(w, mx);
    });
  }
  // a wire that branches gets a dot where it leaves the shared line
  const dots: [number, number][] = [];
  for (const src of new Set(wires.map((w) => w.src))) {
    const ws = wires.filter((w) => w.src === src);
    if (ws.length < 2) continue;
    const far = Math.max(...ws.map((w) => turn.get(w)!));
    for (const x of new Set(ws.map((w) => turn.get(w)!))) if (x < far - 0.5) dots.push([x, ws[0].sy]);
  }

  // bounds
  const tops: number[] = [];
  const bots: number[] = [];
  for (const g of p.gates) {
    const { h } = gateSize(g);
    const cy = y.get(g.id)!;
    tops.push(cy - h / 2 - (g.label !== undefined ? 16 : 6));
    bots.push(cy + h / 2 + (p.names ? 16 : 6));
  }
  for (const i of p.inputs) tops.push(y.get(i.id)! - 16);
  for (const w of backs) tops.push(Math.min(w.sy, w.ty) - 4);
  const top = Math.min(...tops) - 4;
  const bottom = Math.max(...bots, ...p.inputs.map((i) => y.get(i.id)! + 8), ...[...outY.values()].map((v) => v + 8));
  const dy = -top;
  const H = bottom - top + (p.caption !== undefined ? 26 : 6);

  const wireTone = (src: string) => {
    const v = valueOf(src);
    return v === '1' ? { className: 't-accent', stroke: 'var(--tone)', strokeWidth: 2.6 } : v === '0' ? { className: undefined, stroke: 'var(--ink-3)', strokeWidth: 2 } : { className: undefined, stroke: 'var(--ink-2)', strokeWidth: 2 };
  };
  // the value of a wire, once, right where it starts; a gate that only feeds outputs leaves it to the output's name
  const badges = [...p.inputs.map((i) => i.id), ...p.gates.map((g) => g.id)].filter((id) => wires.some((w) => w.src === id && !w.out) || (!gate.has(id) && wires.some((w) => w.src === id)));

  return (
    <Svg h={H}>
      <g transform={`translate(0 ${dy})`}>
        {wires.map((w, i) => {
          const t = wireTone(w.src);
          return <path key={i} d={route.get(w)} className={t.className} fill="none" stroke={t.stroke} strokeWidth={t.strokeWidth} strokeLinejoin="round" />;
        })}
        {dots.map(([x, yy], i) => {
          const src = wires.find((w) => Math.abs(w.sy - yy) < 0.5)?.src ?? '';
          const t = wireTone(src);
          return <circle key={`d${i}`} cx={x} cy={yy} r={2.8} className={t.className} fill={t.stroke} />;
        })}
        {p.gates.map((g) => {
          const cx = colX(depth.get(g.id)!);
          const cy = y.get(g.id)!;
          const { h } = gateSize(g);
          return (
            <g key={g.id} className="fig-pop">
              <GateShape g={g} cx={cx} cy={cy} />
              {g.label !== undefined && <text className="fig-s fig-strong" x={cx} y={cy - h / 2 - 6} textAnchor="middle">{svgText(g.label, locale)}</text>}
              {p.names && <text className="fig-s" x={cx} y={cy + h / 2 + 13} textAnchor="middle" fill="var(--ink-3)">{GATE_NAMES[g.kind][locale.startsWith('de') ? 0 : 1]}</text>}
            </g>
          );
        })}
        {p.inputs.map((i) => (
          <text key={i.id} className="fig-strong" x={lx} y={y.get(i.id)! + 5} textAnchor="end">{svgText(i.label, locale)}</text>
        ))}
        {badges.map((id) => {
          const v = valueOf(id);
          const q = v === undefined && p.ask.includes(id);
          if (v === undefined && !q) return null;
          return (
            <text key={`b${id}`} className={`fig-s fig-strong ${v === '1' || q ? 't-accent fig-tone' : ''}`} x={outX(id) + 4} y={y.get(id)! - 5} fill={v === '0' ? 'var(--ink-3)' : undefined}>
              {q ? '?' : v}
            </text>
          );
        })}
        {p.outputs.map((o, i) => (
          <text key={`o${i}`} className={`fig-strong ${asked(o.from) ? 't-accent fig-tone' : ''}`} x={ex + 5} y={outY.get(i)! + 5}>{outText(o)}</text>
        ))}
      </g>
      {p.caption !== undefined && <text className="fig-s" x={VW / 2} y={H - 8} textAnchor="middle" fill="var(--ink-2)">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ shared parts
function Resistor({ x, y, vertical }: { x: number; y: number; vertical?: boolean }) {
  return vertical ? <rect x={x - 6} y={y - 17} width={12} height={34} rx={2} {...ink} fill="var(--surface)" /> : <rect x={x - 17} y={y - 6} width={34} height={12} rx={2} {...ink} fill="var(--surface)" />;
}
function Ground({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y - 6} V${y} M${x - 10} ${y} H${x + 10} M${x - 6} ${y + 4} H${x + 6} M${x - 2.5} ${y + 8} H${x + 2.5}`} {...ink} />;
}
const Terminal = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r={3.5} fill="var(--surface)" stroke="var(--ink)" strokeWidth={2} />;
const Dot = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r={2.8} fill="var(--ink)" />;

// ------------------------------------------------------------------ op-amp
export function OpampScene({ p, locale }: SceneProps<'opamp'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const de = locale.startsWith('de');
  const k = p.kind;
  const defaults: Record<string, string> = {
    r1: 'R₁',
    r2: 'R₂',
    r3: 'R₃',
    r4: 'R₄',
    uin: k === 'comparator' ? 'U₊' : k === 'differential' ? 'U₁' : de ? 'U_ein' : 'U_in',
    uin2: k === 'comparator' ? 'U₋' : 'U₂',
    uout: de ? 'U_aus' : 'U_out',
  };
  const lab = (part: keyof typeof p.labels) => (p.labels[part] !== undefined ? T(p.labels[part]) : defaults[part]);
  // the minus input is on top for the inverting circuits, the plus input for the others
  const minusTop = k === 'inverting' || k === 'differential';
  const [PT, PB, TX, AX, AY] = [70, 100, 150, 205, 85];
  const parts: ReactNode[] = [];
  const text = (key: string, s: string, x: number, yy: number, anchor: 'start' | 'middle' | 'end' = 'middle') => parts.push(<Sub key={key} className="fig-s fig-strong" text={s} x={x} y={yy} textAnchor={anchor} />);
  let H = 140;
  // the signal input(s)
  if (k === 'inverting' || k === 'differential') {
    parts.push(<path key="in1" d={`M28 ${PT} H63 M97 ${PT} H${TX}`} {...ink} />, <Resistor key="r1" x={80} y={PT} />, <Dot key="n1" x={122} y={PT} />);
    parts.push(<path key="fb" d={`M122 ${PT} V30 H161 M195 30 H240 V${AY}`} {...ink} />, <Resistor key="r2" x={178} y={30} />, <Dot key="no" x={240} y={AY} />);
    text('lr1', lab('r1'), 80, PT - 12);
    text('lr2', lab('r2'), 178, 18);
  }
  if (k === 'inverting') {
    parts.push(<path key="gnd" d={`M${TX} ${PB} H122 V118`} {...ink} />, <Ground key="g" x={122} y={124} />);
  }
  if (k === 'differential') {
    parts.push(<path key="in2" d={`M28 ${PB} H63 M97 ${PB} H${TX}`} {...ink} />, <Resistor key="r3" x={80} y={PB} />, <Dot key="n2" x={122} y={PB} />);
    parts.push(<path key="r4w" d={`M122 ${PB} V111 M122 145 V150`} {...ink} />, <Resistor key="r4" x={122} y={128} vertical />, <Ground key="g" x={122} y={156} />);
    text('lr3', lab('r3'), 80, PB + 21);
    text('lr4', lab('r4'), 110, 132, 'end');
    H = 176;
  }
  if (k === 'noninverting' || k === 'follower' || k === 'comparator') parts.push(<path key="in1" d={`M28 ${PT} H${TX}`} {...ink} />);
  if (k === 'noninverting') {
    parts.push(<path key="fb" d={`M${TX} ${PB} H122 V128 H161 M195 128 H240 V${AY}`} {...ink} />, <Resistor key="r2" x={178} y={128} />, <Dot key="j" x={122} y={128} />, <Dot key="no" x={240} y={AY} />);
    parts.push(<path key="r1w" d={`M122 128 V139 M122 173 V178`} {...ink} />, <Resistor key="r1" x={122} y={156} vertical />, <Ground key="g" x={122} y={184} />);
    text('lr2', lab('r2'), 178, 149);
    text('lr1', lab('r1'), 110, 160, 'end');
    H = 204;
  }
  if (k === 'follower') parts.push(<path key="fb" d={`M${TX} ${PB} H128 V124 H240 V${AY}`} {...ink} />, <Dot key="no" x={240} y={AY} />);
  if (k === 'comparator') {
    parts.push(<path key="in2" d={`M28 ${PB} H${TX}`} {...ink} />, <Terminal key="t2" x={28} y={PB} />);
    text('lu2', lab('uin2'), 28, PB + 20);
    H = 132;
  }
  if (k === 'differential') {
    parts.push(<Terminal key="t2" x={28} y={PB} />);
    text('lu2', lab('uin2'), 28, PB + 20);
  }
  // circuits without a feedback path above the amplifier move up into the empty space
  const up = k === 'noninverting' || k === 'follower' || k === 'comparator' ? 26 : 0;
  return (
    <Svg h={H - up + (p.caption !== undefined ? 22 : 0)}>
      <g transform={`translate(0 ${-up})`}>
      {parts}
      <path d={`M${AX} ${AY} H280`} {...ink} />
      <path d={`M${TX} 55 L${AX} ${AY} L${TX} 115 Z`} {...ink} fill="var(--surface)" className="fig-pop" />
      <text className="fig-strong" x={TX + 8} y={(minusTop ? PT : PB) + 5} fontSize={15}>−</text>
      <text className="fig-strong" x={TX + 7} y={(minusTop ? PB : PT) + 5} fontSize={15}>+</text>
      <Terminal x={28} y={PT} />
      <Terminal x={284} y={AY} />
      <Sub className="fig-s fig-strong" text={lab('uin')} x={28} y={PT - 12} textAnchor="middle" />
      <Sub className="fig-s fig-strong" text={lab('uout')} x={284} y={AY - 12} textAnchor="middle" />
      </g>
      {p.caption !== undefined && <text className="fig-s" x={VW / 2} y={H - up + 12} textAnchor="middle" fill="var(--ink-2)">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ transistors
/** A bipolar transistor: base bar at (x, y), collector up and emitter down to (x + 24, …); the arrow says npn or pnp. */
function Bipolar({ x, y, pnp, stroke = 'var(--ink)' }: { x: number; y: number; pnp?: boolean; stroke?: string }) {
  const ang = Math.atan2(14, 24);
  return (
    <g>
      <path d={`M${x} ${y - 18} V${y + 18}`} {...ink} stroke={stroke} strokeWidth={3} />
      <path d={`M${x} ${y - 9} L${x + 24} ${y - 23} M${x} ${y + 9} L${x + 24} ${y + 23}`} {...ink} stroke={stroke} />
      {pnp ? <path d={head(x + 6, y + 12.5, ang + Math.PI, 7)} {...ink} stroke={stroke} /> : <path d={head(x + 20, y + 20.7, ang, 7)} {...ink} stroke={stroke} />}
    </g>
  );
}

/** A MOSFET: gate plate at x, broken channel at x + 8, drain stub above and source stub below to x + 30. */
function Mos({ x, y, p: pch, stroke = 'var(--ink)' }: { x: number; y: number; p?: boolean; stroke?: string }) {
  return (
    <g>
      <path d={`M${x} ${y - 14} V${y + 14}`} {...ink} stroke={stroke} strokeWidth={2.6} />
      <path d={`M${x + 8} ${y - 18} V${y - 9} M${x + 8} ${y - 5} V${y + 5} M${x + 8} ${y + 9} V${y + 18}`} {...ink} stroke={stroke} strokeWidth={2.6} />
      <path d={`M${x + 8} ${y - 14} H${x + 30} M${x + 8} ${y + 14} H${x + 30} M${x + 8} ${y} H${x + 30} V${pch ? y - 14 : y + 14}`} {...ink} stroke={stroke} />
      {pch ? <path d={head(x + 24, y, 0, 6)} {...ink} stroke={stroke} /> : <path d={head(x + 11, y, Math.PI, 6)} {...ink} stroke={stroke} />}
    </g>
  );
}

function Lamp({ x, y, lit }: { x: number; y: number; lit?: boolean }) {
  return (
    <g>
      {lit && <path d={[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i * Math.PI) / 4; return `M${x + Math.cos(a) * 15} ${y + Math.sin(a) * 15} L${x + Math.cos(a) * 20} ${y + Math.sin(a) * 20}`; }).join(' ')} stroke="var(--amber)" strokeWidth={2} strokeLinecap="round" />}
      <circle cx={x} cy={y} r={11} fill={lit ? 'var(--amber-soft)' : 'var(--surface)'} stroke="var(--ink)" strokeWidth={2} />
      <path d={`M${x - 7.8} ${y - 7.8} l15.6 15.6 M${x + 7.8} ${y - 7.8} l-15.6 15.6`} {...ink} />
    </g>
  );
}

export function TransistorScene({ p, locale }: SceneProps<'transistor'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const de = locale.startsWith('de');
  const tr = (a: string, b: string) => (de ? a : b);
  const defaults: Record<string, string> = {
    b: tr('Basis B', 'base B'),
    c: tr('Kollektor C', 'collector C'),
    e: tr('Emitter E', 'emitter E'),
    g: 'Gate G',
    d: 'Drain D',
    s: 'Source S',
    rb: 'R_B',
    load: tr('Lampe', 'lamp'),
    vcc: '+',
    vin: tr('U_ein', 'U_in'),
    vout: tr('U_aus', 'U_out'),
  };
  const lab = (part: keyof typeof p.labels) => (p.labels[part] !== undefined ? T(p.labels[part]) : defaults[part]);
  const L = (key: string, part: keyof typeof p.labels, x: number, y: number, anchor: 'start' | 'middle' | 'end') => <Sub key={key} className="fig-s fig-strong" text={lab(part)} x={x} y={y} textAnchor={anchor} />;
  let body: ReactNode;
  let H = 150;
  if (p.kind === 'npn' || p.kind === 'pnp') {
    body = (
      <>
        <circle cx={166} cy={80} r={27} fill="none" stroke="var(--line-2)" strokeWidth={1.5} />
        <path d="M104 80 H152 M176 57 V28 M176 103 V132" {...ink} />
        <Bipolar x={152} y={80} pnp={p.kind === 'pnp'} />
        <Terminal x={100} y={80} />
        <Terminal x={176} y={24} />
        <Terminal x={176} y={136} />
        {L('b', 'b', 90, 84, 'end')}
        {L('c', 'c', 186, 28, 'start')}
        {L('e', 'e', 186, 140, 'start')}
      </>
    );
  } else if (p.kind === 'nmos' || p.kind === 'pmos') {
    body = (
      <>
        <path d="M104 80 H146 M176 66 V28 M176 94 V132" {...ink} />
        <Mos x={146} y={80} p={p.kind === 'pmos'} />
        <Terminal x={100} y={80} />
        <Terminal x={176} y={24} />
        <Terminal x={176} y={136} />
        {L('g', 'g', 90, 84, 'end')}
        {L('d', 'd', 186, 28, 'start')}
        {L('s', 's', 186, 140, 'start')}
      </>
    );
  } else if (p.kind === 'switch') {
    const on = p.on === true;
    const cur = 'var(--tone)';
    body = (
      <>
        <path d="M84 92 H123 M157 92 H186 M210 24 V35 M210 57 V69 M210 115 V128" {...ink} />
        <path d="M196 18 H224" {...ink} strokeWidth={2.6} />
        <Resistor x={140} y={92} />
        <Bipolar x={186} y={92} />
        <Lamp x={210} y={46} lit={on} />
        <Ground x={210} y={134} />
        <Terminal x={80} y={92} />
        {L('vin', 'vin', 80, 78, 'middle')}
        {L('rb', 'rb', 140, 78, 'middle')}
        {L('load', 'load', 236, 50, 'start')}
        {L('vcc', 'vcc', 230, 22, 'start')}
        {on && (
          <g className="t-accent fig-pop">
            <path d={`M150 102 H174 ${head(174, 102, 0, 6)}`} fill="none" stroke={cur} strokeWidth={2} strokeLinecap="round" />
            <Sub className="fig-s fig-strong fig-tone" text="I_B" x={160} y={118} textAnchor="middle" />
            <path d={`M222 70 V100 ${head(222, 100, Math.PI / 2, 6)}`} fill="none" stroke={cur} strokeWidth={2} strokeLinecap="round" />
            <Sub className="fig-s fig-strong fig-tone" text="I_C" x={228} y={90} textAnchor="start" />
          </g>
        )}
      </>
    );
  } else {
    // CMOS inverter: pMOS from the supply, nMOS to ground, gates joined at the input, drains at the output
    const inp = p.input;
    const onTone = 'var(--tone)';
    const pOn = inp === 0;
    const nOn = inp === 1;
    body = (
      <>
        <path d="M176 18 H204" {...ink} strokeWidth={2.6} />
        <path d="M190 18 V38 M190 66 V108 M190 136 V146 M190 88 H262 M70 88 H130 M130 52 V124 M130 52 H151 M130 124 H160" {...ink} />
        <circle cx={155.5} cy={52} r={3.5} fill="var(--surface)" stroke="var(--ink)" strokeWidth={2} />
        <g className={pOn ? 't-accent' : undefined}><Mos x={160} y={52} p stroke={pOn ? onTone : undefined} /></g>
        <g className={nOn ? 't-accent' : undefined}><Mos x={160} y={124} stroke={nOn ? onTone : undefined} /></g>
        <Dot x={130} y={88} />
        <Dot x={190} y={88} />
        <Ground x={190} y={152} />
        <Terminal x={66} y={88} />
        <Terminal x={266} y={88} />
        {L('vin', 'vin', 66, 74, 'middle')}
        {L('vout', 'vout', 266, 107, 'middle')}
        {L('vcc', 'vcc', 210, 22, 'start')}
        <text className="fig-s" x={222} y={42} fill="var(--ink-3)">pMOS</text>
        <text className="fig-s" x={222} y={136} fill="var(--ink-3)">nMOS</text>
        {inp !== undefined && (
          <>
            <text className="fig-s fig-strong t-accent fig-tone" x={78} y={104}>{inp}</text>
            <text className={`fig-s fig-strong ${pOn ? 't-accent fig-tone' : ''}`} x={222} y={56} fill={pOn ? undefined : 'var(--ink-3)'}>{pOn ? tr('leitet', 'on') : tr('sperrt', 'off')}</text>
            <text className={`fig-s fig-strong ${nOn ? 't-accent fig-tone' : ''}`} x={222} y={150} fill={nOn ? undefined : 'var(--ink-3)'}>{nOn ? tr('leitet', 'on') : tr('sperrt', 'off')}</text>
          </>
        )}
      </>
    );
    H = 170;
  }
  return (
    <Svg h={H + (p.caption !== undefined ? 22 : 0)}>
      {body}
      {p.caption !== undefined && <text className="fig-s" x={VW / 2} y={H + 12} textAnchor="middle" fill="var(--ink-2)">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}
