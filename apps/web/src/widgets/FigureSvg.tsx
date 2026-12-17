/**
 * The drawn scenes of the figure widget (see packages/engine/src/widgets/figure.ts): everything
 * that needs geometry. All of them share one coordinate width (320, a phone's content width),
 * take their colours from the tone classes in styles.css and never show more than the task says.
 */
import { useId, type ReactNode } from 'react';
import { figureText, moleculeOf, nodeEdges, nodeLayers, plotValue, type FigureLabel, type FigureOf, type FigureScene, type FigureTone } from '@lumen/engine';
import { svgText } from './svgText.tsx';

export const CYCLE: FigureTone[] = ['a', 'b', 'c', 'd', 'e'];
/** Tone class of a mark: its own tone, or the next of the cycle. */
export const tc = (tone: FigureTone | undefined, i = 0) => `t-${tone ?? CYCLE[i % CYCLE.length]}`;

const VW = 320;
const TAU = Math.PI * 2;

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };

export function Svg({ w = VW, h, max = 420, children }: { w?: number; h: number; max?: number; children: ReactNode }) {
  return (
    <svg className="fig-svg" viewBox={`0 0 ${w} ${Math.round(h)}`} style={{ maxWidth: max }} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An arrow head at (x, y) pointing along `ang` (radians, screen coordinates). */
export function head(x: number, y: number, ang: number, s = 8): string {
  const a1 = ang + Math.PI * 0.84;
  const a2 = ang - Math.PI * 0.84;
  return `M${(x + Math.cos(a1) * s).toFixed(1)},${(y + Math.sin(a1) * s).toFixed(1)} L${x.toFixed(1)},${y.toFixed(1)} L${(x + Math.cos(a2) * s).toFixed(1)},${(y + Math.sin(a2) * s).toFixed(1)}`;
}

/** Breaks a label into at most `lines` lines of about `max` characters. */
/** Where to cut a word that is too long for its line: after a vowel that is followed by a consonant (Lebens|gemeinschaft). */
function cutWord(word: string, max: number): [string, string] | null {
  if (word.length <= max || max < 6) return null;
  const V = (c: string | undefined) => !!c && /[aeiouäöüy]/i.test(c);
  const C = (c: string | undefined) => !!c && /[a-zäöüß]/i.test(c) && !V(c);
  // German syllables, roughly: split a double consonant (Halbad-dierer), between two consonants before a vowel
  // (Lebens-gemeinschaft), or before a single consonant between vowels (Pum-pe … Na-trium); never inside ch, ck, sch
  const ok = (i: number) => {
    const [a, b, c] = [word[i - 1], word[i], word[i + 1]];
    if (word.length - i < 3 || i < 3) return false;
    if (/^(ch|ck|ph|th|qu)$/i.test(a + b) || /sch/i.test(word.slice(i - 2, i + 1)) || /sch/i.test(word.slice(i - 1, i + 2))) return false;
    // pairs that begin a syllable together stay together: Na-trium, Zellmem-bran, Mitochon-drium
    const pair = (x: string) => /^(bl|br|dr|fl|fr|gl|gr|kl|kr|pl|pr|tr)$/i.test(x);
    if (pair(b + c) && V(word[i + 2])) return true;
    if (C(a) && a.toLowerCase() === b?.toLowerCase()) return true;
    if (C(a) && C(b) && V(c)) return !pair(a + b);
    return V(a) && C(b) && V(c);
  };
  for (let i = max - 1; i >= Math.ceil(max / 2); i--) if (ok(i)) return [`${word.slice(0, i)}-`, word.slice(i)];
  return [`${word.slice(0, max - 1)}-`, word.slice(max - 1)];
}

function wrap(text: string, max: number, lines = 2): string[] {
  // pieces of a line: words, and parts of hyphenated words that hang on without a space (Natrium-|Kalium-|Pumpe)
  const pieces: { t: string; glue: boolean }[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    word.replace(/-(?=\S)/g, '-\u0000').split('\u0000').forEach((t, k) => pieces.push({ t, glue: k > 0 }));
  }
  if (lines > 1 && pieces.length === 1) {
    const cut = cutWord(pieces[0].t, max);
    if (cut) return cut;
  }
  const out: string[] = [];
  let cur = '';
  for (const { t, glue } of pieces) {
    const next = cur ? `${cur}${glue ? '' : ' '}${t}` : t;
    if (cur && next.length > max && out.length < lines - 1) {
      out.push(cur);
      cur = t;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

// ------------------------------------------------------------------ pie
export function PieScene({ p, locale }: SceneProps<'pie'>) {
  const total = p.slices.reduce((s, x) => s + x.value, 0) || 1;
  // only named slices get a line in the legend
  const named = p.slices.map((s, i) => ({ s, i })).filter(({ s }) => s.label !== undefined);
  const labelled = named.length > 0;
  const R = 76;
  const r0 = p.ring ? 46 : 0;
  const cx = labelled ? 92 : VW / 2;
  const cy = 88;
  const mid = (R + r0) / 2;
  const C = TAU * mid;
  const gap = p.slices.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  let at = 0;
  const rowH = 24;
  const ly = cy - (named.length * rowH) / 2 + rowH / 2;
  return (
    <Svg h={176}>
      <circle cx={cx} cy={cy} r={mid} fill="none" stroke="var(--surface-3)" strokeWidth={R - r0} />
      {p.slices.map((s, i) => {
        const len = (s.value / total) * C;
        const off = at;
        at += len;
        if (len <= 0) return null;
        return <circle key={i} className={`${tc(s.tone, i)} fig-arc`} cx={cx} cy={cy} r={mid} fill="none" stroke="var(--tone)" strokeWidth={R - r0} strokeDasharray={`${Math.max(0.5, len - gap).toFixed(2)} ${C.toFixed(2)}`} strokeDashoffset={(-off).toFixed(2)} transform={`rotate(-90 ${cx} ${cy})`} />;
      })}
      {p.ring && p.center !== undefined && (() => {
        // the hole is ~88 px wide: a longer centre text gets a smaller type and, at most, the hole's width
        const c = figureText(p.center, locale);
        const big = c.length <= 5;
        const w = c.length * (big ? 14 : 8.2);
        return <text className={big ? 'fig-big' : 'fig-strong'} x={cx} y={cy + (big ? 7 : 5)} textAnchor="middle" textLength={w > 84 ? 84 : undefined} lengthAdjust={w > 84 ? 'spacingAndGlyphs' : undefined}>{c}</text>;
      })()}
      {labelled &&
        named.map(({ s, i }, k) => (
          <g key={i} className={tc(s.tone, i)}>
            <rect x={188} y={ly + k * rowH - 6} width={12} height={12} rx={4} fill="var(--tone)" />
            <text x={207} y={ly + k * rowH + 4.5}>{svgText(s.label, locale)}</text>
          </g>
        ))}
    </Svg>
  );
}

// ------------------------------------------------------------------ shapes
type ShapeItem = FigureOf<'shapes'>['items'][number];

/** Corners of a regular polygon standing on a flat side, in a box of width 1 (y downwards). */
function polygonPoints(n: number): { pts: [number, number][]; ratio: number } {
  const raw = Array.from({ length: n }, (_u, k) => {
    const a = Math.PI / 2 + Math.PI / n + (TAU * k) / n;
    return [Math.cos(a), Math.sin(a)] as [number, number];
  });
  const xs = raw.map((q) => q[0]);
  const ys = raw.map((q) => q[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const pts = raw.map(([x, y]) => [(x - Math.min(...xs)) / w, (y - Math.min(...ys)) / w] as [number, number]);
  return { pts, ratio: (Math.max(...ys) - Math.min(...ys)) / w };
}

/** An angle arc at corner P between the directions to A and B, with its label inside the angle. */
function cornerArc(key: string, P: [number, number], A: [number, number], B: [number, number], label: string | null, r = 20): ReactNode {
  let a1 = Math.atan2(A[1] - P[1], A[0] - P[0]);
  let a2 = Math.atan2(B[1] - P[1], B[0] - P[0]);
  let d = a2 - a1;
  while (d <= -Math.PI) d += TAU;
  while (d > Math.PI) d -= TAU;
  if (d < 0) [a1, a2, d] = [a2, a1, -d];
  const mid = a1 + d / 2;
  // the label's centre sits far enough out that its box clears the arc; narrow angles push it further
  const half = ((label ?? '').length * 6.4) / 2;
  const lr = r + 7 + half * Math.abs(Math.cos(mid)) + 6 * Math.abs(Math.sin(mid)) + Math.max(0, 0.9 - d) * 16;
  return (
    <g key={key}>
      <path d={`M${P[0] + r * Math.cos(a1)} ${P[1] + r * Math.sin(a1)} A${r} ${r} 0 0 1 ${P[0] + r * Math.cos(a1 + d)} ${P[1] + r * Math.sin(a1 + d)}`} fill="none" stroke="var(--tone)" strokeWidth={1.5} />
      {label !== null && <text className="fig-halo fig-s" x={P[0] + lr * Math.cos(mid)} y={P[1] + lr * Math.sin(mid) + 4} textAnchor="middle">{label}</text>}
    </g>
  );
}

/**
 * Where a triangle's top corner stands: `share` of the base from the left end (may lie
 * outside 0…1 for an obtuse triangle) and, from side lengths, its true height.
 */
function triangleApex(it: ShapeItem): { share: number; h?: number } {
  if (it.legs) {
    const [a, b] = it.legs;
    const px = (it.w ** 2 + a ** 2 - b ** 2) / (2 * it.w);
    return { share: px / it.w, h: Math.sqrt(Math.max(0, a ** 2 - px ** 2)) };
  }
  return { share: it.apex ?? 0.5 };
}

/** Size of a shape in the task's units, with what its 3D drawing adds. */
function shapeSize(it: ShapeItem): { w: number; h: number; W: number; H: number } {
  const w = it.w;
  switch (it.shape) {
    case 'circle':
    case 'sphere':
    case 'square':
      return { w, h: w, W: w, H: w };
    case 'cube':
      return { w, h: w, W: w * 1.36, H: w * 1.36 };
    case 'rect': {
      const h = it.h ?? w * 0.6;
      return { w, h, W: w, H: h };
    }
    case 'cuboid': {
      const h = it.h ?? w * 0.6;
      const dz = 0.36 * Math.min(w, h);
      return { w, h, W: w + dz, H: h + dz };
    }
    case 'triangle': {
      const apex = triangleApex(it);
      const h = apex.h ?? it.h ?? w * 0.8;
      return { w, h, W: w * (Math.max(1, apex.share) - Math.min(0, apex.share)), H: h };
    }
    case 'rtriangle': {
      const h = it.h ?? w * 0.75;
      return { w, h, W: w, H: h };
    }
    case 'parallelogram': {
      const h = it.h ?? w * 0.5;
      return { w, h, W: w + h * 0.45, H: h };
    }
    case 'trapezoid': {
      const h = it.h ?? w * 0.5;
      return { w, h, W: w, H: h };
    }
    case 'polygon': {
      const h = w * polygonPoints(it.sides ?? 6).ratio;
      return { w, h, W: w, H: h };
    }
    case 'lshape': {
      const h = it.h ?? w * 0.8;
      return { w, h, W: w, H: h };
    }
    case 'cylinder': {
      const h = it.h ?? w * 1.2;
      return { w, h, W: w, H: h + w * 0.32 };
    }
    case 'cone': {
      const h = it.h ?? w * 1.1;
      return { w, h, W: w, H: h + w * 0.16 };
    }
    case 'pyramid': {
      const h = it.h ?? w * 0.9;
      return { w, h, W: w * 1.3, H: h + w * 0.3 };
    }
  }
}

function OneShape({ it, x, y, k, locale }: { it: ShapeItem; x: number; y: number; k: number; locale: string }) {
  const s = shapeSize(it);
  const w = s.w * k;
  const h = s.h * k;
  const W = s.W * k;
  const H = s.H * k;
  const lb = it.labels;
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const fill = { fill: 'var(--tone-soft)', stroke: 'var(--tone)', strokeWidth: 2, strokeLinejoin: 'round' as const };
  const thin = { fill: 'none', stroke: 'var(--tone)', strokeWidth: 1.5 };
  const dash = { ...thin, strokeDasharray: '4 4' };
  const out: ReactNode[] = [];
  const text = (key: string, tx: number, ty: number, v: FigureLabel | undefined, anchor: 'start' | 'middle' | 'end' = 'middle') => v !== undefined && out.push(<text key={key} className="fig-halo" x={tx} y={ty} textAnchor={anchor}>{svgText(v, locale)}</text>);
  switch (it.shape) {
    case 'circle':
    case 'sphere': {
      const r = w / 2;
      const cx = x + r;
      const cy = y + r;
      out.push(<circle key="c" cx={cx} cy={cy} r={r} {...fill} />);
      if (it.shape === 'sphere') out.push(<ellipse key="e" cx={cx} cy={cy} rx={r} ry={r * 0.3} {...dash} />);
      if (lb.dia !== undefined) {
        out.push(<path key="d" d={`M${cx - r} ${cy} H${cx + r}`} {...thin} />, <circle key="dm" cx={cx} cy={cy} r={2.5} fill="var(--tone)" />);
        text('dt', cx, cy - 7, lb.dia);
      } else if (lb.r !== undefined) {
        out.push(<path key="r" d={`M${cx} ${cy} H${cx + r}`} {...thin} />, <circle key="rm" cx={cx} cy={cy} r={2.5} fill="var(--tone)" />);
        text('rt', cx + r / 2, cy - (it.shape === 'sphere' ? Math.max(7, r * 0.3 + 5) : 7), lb.r);
      }
      text('ct', cx, cy + (lb.dia !== undefined || lb.r !== undefined ? 20 : 4.5), lb.center);
      break;
    }
    case 'square':
    case 'rect':
      out.push(<rect key="r" x={x} y={y} width={w} height={h} rx={3} {...fill} />);
      if (lb.diag !== undefined) {
        out.push(<path key="dg-line" d={`M${x} ${y + h} L${x + w} ${y}`} {...dash} strokeWidth={2} />);
        text('dg', x + w / 2 - 6, y + h / 2 - 6, lb.diag, 'end');
      }
      text('w', x + w / 2, y + h + 16, lb.w);
      text('h', x - 7, y + h / 2 + 4, lb.h, 'end');
      text('c', x + w / 2, y + h / 2 + 4.5, lb.center);
      break;
    case 'cube':
    case 'cuboid': {
      const dz = W - w;
      const fy = y + dz;
      out.push(
        <path key="top" d={`M${x} ${fy} l${dz} ${-dz} h${w} l${-dz} ${dz} Z`} {...fill} fill="var(--tone-mid)" />,
        <path key="side" d={`M${x + w} ${fy} l${dz} ${-dz} v${h} l${-dz} ${dz} Z`} {...fill} fill="var(--tone-mid)" />,
        <rect key="front" x={x} y={fy} width={w} height={h} {...fill} />,
      );
      text('w', x + w / 2, fy + h + 16, lb.w);
      text('h', x - 7, fy + h / 2 + 4, lb.h, 'end');
      text('d', x + w + dz / 2 + 8, fy + h - dz / 2 + 12, lb.d, 'start');
      if (lb.diag !== undefined) {
        out.push(<path key="dg-line" d={`M${x} ${fy + h} L${x + w + dz} ${fy - dz}`} {...dash} strokeWidth={2} />);
        text('dg', x + (w + dz) / 2 - 4, fy + (h - dz) / 2 - 4, lb.diag, 'end');
      }
      text('c', x + w / 2, fy + h / 2 + 4.5, lb.center);
      break;
    }
    case 'triangle': {
      // an obtuse triangle's top corner may stand beside the base: the base moves right to make room
      const { share } = triangleApex(it);
      const x0 = x - Math.min(0, share) * w;
      const cx = x0 + share * w;
      out.push(<path key="t" d={`M${x0} ${y + h} H${x0 + w} L${cx} ${y} Z`} {...fill} />);
      if (lb.h !== undefined) {
        // the height falls outside the base of an obtuse triangle: extend the base dashed
        if (cx < x0 || cx > x0 + w) out.push(<path key="hx" d={`M${Math.min(cx, x0)} ${y + h} H${Math.max(cx, x0 + w)}`} {...dash} />);
        out.push(<path key="hl" d={`M${cx} ${y} V${y + h}`} {...dash} />);
        text('h', cx + 6, y + h * 0.62, lb.h, 'start');
      }
      text('w', x0 + w / 2, y + h + 16, lb.w);
      text('a', (x0 + cx) / 2 - 7, y + h / 2, lb.a, 'end');
      text('b', (x0 + w + cx) / 2 + 7, y + h / 2, lb.b, 'start');
      const A: [number, number] = [x0, y + h];
      const B: [number, number] = [x0 + w, y + h];
      const C: [number, number] = [cx, y];
      if (lb.angle !== undefined) out.push(cornerArc('a1', A, B, C, T(lb.angle)));
      if (lb.angle2 !== undefined) out.push(cornerArc('a2', B, C, A, T(lb.angle2)));
      if (lb.angle3 !== undefined) out.push(cornerArc('a3', C, A, B, T(lb.angle3), 16));
      if (lb.ext !== undefined) {
        // the base drawn on past the bottom right corner; the exterior angle sits between it and the right side
        const E: [number, number] = [B[0] + 34, B[1]];
        out.push(<path key="ex" d={`M${B[0]} ${B[1]} H${E[0]}`} {...dash} />, cornerArc('ae', B, E, C, T(lb.ext), 16));
      }
      text('c', (x0 + x0 + w + cx) / 3, y + h * 0.7, lb.center);
      break;
    }
    case 'rtriangle': {
      out.push(<path key="t" d={`M${x} ${y + h} H${x + w} L${x} ${y} Z`} {...fill} />, <path key="ra" d={`M${x} ${y + h - 11} h11 v11`} {...thin} />);
      text('w', x + w / 2, y + h + 16, lb.w);
      text('h', x - 7, y + h / 2 + 4, lb.h, 'end');
      text('hyp', x + w / 2 + 8, y + h / 2 - 5, lb.hyp, 'start');
      if (lb.angle !== undefined) {
        const a = Math.atan2(h, w);
        out.push(<path key="arc" d={`M${x + w - 22} ${y + h} A22 22 0 0 1 ${x + w - 22 * Math.cos(a)} ${y + h - 22 * Math.sin(a)}`} {...thin} />);
        text('an', x + w - 28, y + h - 5, lb.angle, 'end');
      }
      if (lb.angle2 !== undefined) out.push(cornerArc('a2', [x, y], [x, y + h], [x + w, y + h], T(lb.angle2), 18));
      text('c', x + w * 0.3, y + h * 0.72, lb.center);
      break;
    }
    case 'parallelogram': {
      const sk = W - w;
      out.push(<path key="p" d={`M${x} ${y + h} h${w} l${sk} ${-h} h${-w} Z`} {...fill} />);
      if (lb.h !== undefined) {
        out.push(<path key="hl" d={`M${x + sk} ${y} V${y + h}`} {...dash} />);
        text('h', x + sk + 6, y + h / 2 + 4, lb.h, 'start');
      }
      text('w', x + w / 2, y + h + 16, lb.w);
      text('a', x + sk / 2 - 7, y + h / 2 + 2, lb.a, 'end');
      text('c', x + W / 2, y + h / 2 + 4.5, lb.center);
      break;
    }
    case 'trapezoid': {
      const inset = w * 0.2;
      out.push(<path key="p" d={`M${x} ${y + h} h${w} l${-inset} ${-h} h${-(w - 2 * inset)} Z`} {...fill} />);
      if (lb.h !== undefined) {
        out.push(<path key="hl" d={`M${x + inset} ${y} V${y + h}`} {...dash} />);
        text('h', x + inset + 6, y + h / 2 + 4, lb.h, 'start');
      }
      text('w', x + w / 2, y + h + 16, lb.w);
      text('a', x + w / 2, y - 6, lb.a);
      text('c', x + w / 2 + 14, y + h / 2 + 4.5, lb.center);
      break;
    }
    case 'polygon': {
      const pts = polygonPoints(it.sides ?? 6).pts.map(([px, py]) => [x + px * w, y + py * w] as [number, number]);
      out.push(<path key="p" d={`M${pts.map((q) => q.join(' ')).join(' L')} Z`} {...fill} />);
      // pts[0] is the bottom left corner, pts[n − 1] the bottom right one
      const [P0, Pn] = [pts[0], pts[pts.length - 1]];
      text('w', (P0[0] + Pn[0]) / 2, P0[1] + 16, lb.w);
      if (lb.angle !== undefined) out.push(cornerArc('an', P0, Pn, pts[1], T(lb.angle), 18));
      // a label at every corner (an irregular polygon's angles, drawn on a regular one)
      (it.corners ?? []).forEach((c, i) => {
        const label = T(c);
        if (label) out.push(cornerArc(`k${i}`, pts[i], pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length], label, 14));
      });
      text('c', x + w / 2, y + h / 2 + 4.5, lb.center);
      break;
    }
    case 'lshape': {
      const [cw, ch] = it.cut ?? [it.w / 2, (it.h ?? it.w * 0.8) / 2];
      const kx = w / it.w;
      const cx = Math.min(w - 8, cw * kx);
      const cy = Math.min(h - 8, ch * kx);
      out.push(<path key="l" d={`M${x} ${y + h} H${x + w} V${y + cy} H${x + w - cx} V${y} H${x} Z`} {...fill} />);
      text('w', x + w / 2, y + h + 16, lb.w);
      text('h', x - 7, y + h / 2 + 4, lb.h, 'end');
      text('a', x + (w - cx) / 2, y - 6, lb.a);
      text('b', x + w + 7, y + cy + (h - cy) / 2 + 4, lb.b, 'start');
      text('c', x + (w - cx) / 2, y + h * 0.62, lb.center);
      break;
    }
    case 'cylinder': {
      const rx = w / 2;
      const ry = w * 0.16;
      const cx = x + rx;
      const ty = y + ry;
      out.push(
        <path key="body" d={`M${x} ${ty} v${h} a${rx} ${ry} 0 0 0 ${w} 0 v${-h}`} {...fill} />,
        <path key="back" d={`M${x} ${ty + h} a${rx} ${ry} 0 0 1 ${w} 0`} {...dash} />,
        <ellipse key="top" cx={cx} cy={ty} rx={rx} ry={ry} {...fill} fill="var(--tone-mid)" />,
      );
      if (lb.dia !== undefined) {
        out.push(<path key="dl" d={`M${x} ${ty} H${x + w}`} {...thin} />);
        text('dia', cx, ty - ry - 5, lb.dia);
      } else if (lb.r !== undefined) {
        out.push(<path key="rl" d={`M${cx} ${ty} H${x + w}`} {...thin} />, <circle key="rm" cx={cx} cy={ty} r={2.2} fill="var(--tone)" />);
        text('r', cx + rx / 2, ty - ry - 5, lb.r);
      }
      text('h', x + w + 7, ty + h / 2 + 4, lb.h, 'start');
      text('c', cx, ty + h / 2 + 8, lb.center);
      break;
    }
    case 'cone': {
      const rx = w / 2;
      const ry = w * 0.16;
      const cx = x + rx;
      const by = y + h;
      out.push(<path key="body" d={`M${x} ${by} L${cx} ${y} L${x + w} ${by} a${rx} ${ry} 0 0 1 ${-w} 0 Z`} {...fill} />, <path key="back" d={`M${x} ${by} a${rx} ${ry} 0 0 1 ${w} 0`} {...dash} />);
      if (lb.h !== undefined) {
        out.push(<path key="hl" d={`M${cx} ${y} V${by}`} {...dash} />);
        text('h', cx + 6, y + h * 0.6, lb.h, 'start');
      }
      if (lb.r !== undefined) {
        out.push(<path key="rl" d={`M${cx} ${by} H${x + w}`} {...thin} />);
        text('r', cx + rx / 2, by + ry + 14, lb.r);
      }
      text('dia', cx, by + ry + 14, lb.r === undefined ? lb.dia : undefined);
      text('a', x + w * 0.78 + 7, y + h / 2, lb.a, 'start');
      break;
    }
    case 'pyramid': {
      const bw = w;
      const sk = w * 0.3;
      const by = y + H;
      const apex = [x + (bw + sk) / 2, y] as const;
      const A = [x, by] as const;
      const B = [x + bw, by] as const;
      const Cc = [x + bw + sk, by - sk] as const;
      const D = [x + sk, by - sk] as const;
      out.push(
        <path key="base" d={`M${A[0]} ${A[1]} L${D[0]} ${D[1]} L${Cc[0]} ${Cc[1]}`} {...dash} />,
        <path key="back" d={`M${D[0]} ${D[1]} L${apex[0]} ${apex[1]}`} {...dash} />,
        <path key="f1" d={`M${A[0]} ${A[1]} L${B[0]} ${B[1]} L${apex[0]} ${apex[1]} Z`} {...fill} />,
        <path key="f2" d={`M${B[0]} ${B[1]} L${Cc[0]} ${Cc[1]} L${apex[0]} ${apex[1]} Z`} {...fill} fill="var(--tone-mid)" />,
      );
      if (lb.h !== undefined) {
        out.push(<path key="hl" d={`M${apex[0]} ${apex[1]} V${by - sk / 2}`} {...dash} />);
        text('h', apex[0] + 6, y + h * 0.55, lb.h, 'start');
      }
      text('w', x + bw / 2, by + 16, lb.w);
      break;
    }
  }
  return <>{out}</>;
}

export function ShapesScene({ p, locale }: SceneProps<'shapes'>) {
  const GAP = 16;
  const COPY = 8;
  const MAXH = 128;
  const sizes = p.items.map(shapeSize);
  const pads = p.items.map((it) => {
    const lb = it.labels;
    const sideL = ['square', 'rect', 'cube', 'cuboid', 'rtriangle', 'lshape'].includes(it.shape) ? lb.h : ['triangle', 'parallelogram'].includes(it.shape) ? lb.a : undefined;
    const sideR = it.shape === 'cylinder' ? lb.h : it.shape === 'triangle' ? lb.b : it.shape === 'cone' ? lb.a : ['cube', 'cuboid'].includes(it.shape) ? lb.d : it.shape === 'rtriangle' ? lb.hyp : it.shape === 'lshape' ? lb.b : undefined;
    const est = (v: FigureLabel | undefined) => (v === undefined ? 0 : Math.min(74, figureText(v, locale).length * 6.6 + 10));
    const top = ((it.shape === 'trapezoid' || it.shape === 'lshape') && lb.a !== undefined) || (it.shape === 'cylinder' && (lb.r !== undefined || lb.dia !== undefined)) ? 18 : it.shape === 'triangle' && lb.angle3 !== undefined ? 10 : 6;
    const bottom = (lb.w !== undefined || (it.shape === 'cone' && (lb.r !== undefined || lb.dia !== undefined)) ? 20 : 6) + (it.caption !== undefined ? 20 : 0);
    const ext = it.shape === 'triangle' && lb.ext !== undefined ? 36 + est(lb.ext) * 0.6 : 0;
    return { l: est(sideL), r: Math.max(it.shape === 'rtriangle' ? est(sideR) * 0.5 : est(sideR), ext), top, bottom };
  });
  const units = p.items.map((it, i) => sizes[i].W * it.n);
  const fixed = pads.reduce((s, q) => s + q.l + q.r, 0) + GAP * (p.items.length - 1) + p.items.reduce((s, it) => s + COPY * (it.n - 1), 0) + 16;
  const scales = (room: number) =>
    p.scale === 'true'
      ? p.items.map(() => Math.min(room / units.reduce((s, u) => s + u, 0), MAXH / Math.max(...sizes.map((s) => s.H))))
      : p.items.map((_it, i) => Math.min(room / p.items.length / units[i], MAXH / sizes[i].H));
  const widthsAt = (k: number[]) => p.items.map((it, i) => pads[i].l + pads[i].r + k[i] * units[i] + COPY * (it.n - 1));
  // a caption wider than its (small) shape widens the slot; the shapes shrink to make room
  const capW = p.items.map((it) => (it.caption === undefined ? 0 : figureText(it.caption, locale).length * 6.4 + 8));
  let ks = scales(VW - fixed);
  const extra = widthsAt(ks).reduce((s, w, i) => s + Math.max(0, capW[i] - w), 0);
  if (extra > 0) ks = scales(Math.max(40, VW - fixed - extra));
  const widths = widthsAt(ks);
  const slots = widths.map((w, i) => Math.max(w, capW[i]));
  const top = Math.max(...pads.map((q) => q.top));
  const drawH = Math.max(...sizes.map((s, i) => s.H * ks[i]));
  const bottom = Math.max(...pads.map((q) => q.bottom));
  let x = (VW - slots.reduce((s, w) => s + w, 0) - GAP * (p.items.length - 1)) / 2;
  // one caption under all the shapes
  const under = p.caption !== undefined ? 20 : 0;
  return (
    <Svg h={top + drawH + bottom + 6 + under}>
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={top + drawH + bottom + under} textAnchor="middle">{svgText(p.caption, locale)}</text>}
      {p.items.map((it, i) => {
        const k = ks[i];
        const s = sizes[i];
        const x0 = x + (slots[i] - widths[i]) / 2 + pads[i].l;
        const y0 = top + drawH - s.H * k;
        const slot = slots[i];
        x += slot + GAP;
        return (
          <g key={i} className={tc(it.tone, i)}>
            {Array.from({ length: it.n }, (_u, c) => (
              <OneShape key={c} it={c === 0 ? it : { ...it, labels: {} }} x={x0 + c * (s.W * k + COPY)} y={y0} k={k} locale={locale} />
            ))}
            {it.caption !== undefined && <text className="fig-cap" x={x0 + (k * units[i] + COPY * (it.n - 1)) / 2} y={top + drawH + bottom - 2} textAnchor="middle">{svgText(it.caption, locale)}</text>}
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ nodes
type Box = { id: string; x: number; y: number; w: number; h: number; round: boolean };

/** The point where the line from a box's centre towards (tx, ty) leaves the box. */
function edgePoint(b: Box, tx: number, ty: number, pad = 3): [number, number] {
  const dx = tx - b.x;
  const dy = ty - b.y;
  if (!dx && !dy) return [b.x, b.y];
  if (b.round) {
    const d = Math.hypot(dx, dy);
    const r = b.w / 2 + pad;
    return [b.x + (dx / d) * r, b.y + (dy / d) * r];
  }
  const sx = dx ? (b.w / 2 + pad) / Math.abs(dx) : Infinity;
  const sy = dy ? (b.h / 2 + pad) / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return [b.x + dx * s, b.y + dy * s];
}

/** How wide a word is likely to be drawn, in picture units: capitals and m/w are wide, i and l narrow. */
function wordWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += /[mwMW%…]/.test(ch) ? 0.9 : /[A-ZÄÖÜ]/.test(ch) ? 0.7 : /[ijlI.,:;'’|! ]/.test(ch) ? 0.29 : /[ftr()-]/.test(ch) ? 0.39 : 0.6;
  return em * size;
}

type TextBox = { l: number; r: number; t: number; b: number };
type Seg = [number, number, number, number];
type Spot = { x: number; y: number; anchor: 'start' | 'middle' | 'end' };

/** How much of a line runs through a box, in picture units (Liang–Barsky). */
function runThrough([x1, y1, x2, y2]: Seg, q: TextBox): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let a = 0;
  let b = 1;
  for (const [p, d] of [[-dx, x1 - q.l], [dx, q.r - x1], [-dy, y1 - q.t], [dy, q.b - y1]]) {
    if (p === 0) {
      if (d < 0) return 0;
    } else if (p < 0) a = Math.max(a, d / p);
    else b = Math.min(b, d / p);
  }
  return b > a ? Math.hypot(dx, dy) * (b - a) : 0;
}

/** The box a 12px label fills when its baseline starts, centres or ends at the spot. */
function textBox({ x, y, anchor }: Spot, w: number): TextBox {
  const l = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { l, r: l + w, t: y - 10, b: y + 3 };
}

export function NodesScene({ p, locale }: SceneProps<'nodes'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const n = p.nodes.length;
  const edges = nodeEdges(p);
  const directed = p.directed ?? p.layout !== 'graph';
  const tall = (node: (typeof p.nodes)[number]) => 34 + (node.sub !== undefined ? 14 : 0) + (node.icon ? 20 : 0);
  const round = p.layout === 'graph' && p.nodes.every((x) => T(x.label).length <= 3 && x.sub === undefined && !x.icon);
  const charsOf = (w: number) => Math.max(4, Math.floor((w - 10) / 6.3));
  const layout = (nodeH: number) => {
    const boxes = new Map<string, Box>();
    let H = 0;
    let nodeW = 92;
    if (p.layout === 'tree') {
      // a tidy tree: leaves side by side in order, every parent centred over its children,
      // so a factor tree (140 → 2 · 70 → 2 · 35 …) never crosses its own edges
      const layers = nodeLayers(p);
      const level = new Map(layers.flatMap((l, li) => l.map((id): [string, number] => [id, li])));
      const kids = new Map<string, string[]>();
      const placed = new Set<string>();
      for (const e of edges) {
        if (placed.has(e.to) || level.get(e.to) !== (level.get(e.from) ?? -9) + 1) continue;
        kids.set(e.from, [...(kids.get(e.from) ?? []), e.to]);
        placed.add(e.to);
      }
      // children keep the order of the node list, as before
      const order = new Map(p.nodes.map((nd, i): [string, number] => [nd.id, i]));
      for (const ch of kids.values()) ch.sort((x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0));
      const slot = new Map<string, number>();
      let leaves = 0;
      const place = (id: string): number => {
        if (slot.has(id)) return slot.get(id)!;
        const ch = kids.get(id) ?? [];
        const at = ch.length ? (() => {
          const xs = ch.map(place);
          return (xs[0] + xs[xs.length - 1]) / 2;
        })() : leaves++;
        slot.set(id, at);
        return at;
      };
      for (const id of layers.flat()) if (!placed.has(id)) place(id);
      const span = VW / Math.max(1, leaves);
      nodeW = Math.min(100, span - 8);
      const vgap = edges.some((e) => e.label !== undefined) ? 46 : 34;
      for (const [id, li] of level) boxes.set(id, { id, x: span * ((slot.get(id) ?? 0) + 0.5), y: 8 + nodeH / 2 + li * (nodeH + vgap), w: nodeW, h: nodeH, round: false });
      H = 16 + layers.length * nodeH + (layers.length - 1) * vgap;
    } else if (p.layout === 'cycle') {
      // many short stations (the 12 hours of a clock) get narrow boxes, so the ring does not overlap itself
      const longest = Math.max(...p.nodes.map((nd) => Math.max(T(nd.label).length * 6.6, nd.sub !== undefined ? T(nd.sub).length * 5.8 : 0))) + 16;
      nodeW = n > 6 ? Math.min(78, Math.max(n > 8 ? 34 : 48, longest)) : n > 5 ? 78 : 92;
      const ry = n > 4 ? 96 : 76;
      const rx = (VW - nodeW) / 2 - 8;
      p.nodes.forEach((node, i) => {
        const a = (i / n) * TAU;
        boxes.set(node.id, { id: node.id, x: VW / 2 + rx * Math.sin(a), y: ry + nodeH / 2 + 8 - ry * Math.cos(a), w: nodeW, h: nodeH, round: false });
      });
      H = 2 * ry + nodeH + 16;
    } else if (p.layout === 'graph') {
      const hh = round ? 34 : nodeH;
      const span = 190;
      // only the rows in use take height: a graph whose nodes all sit on one line is one box high
      const ys = p.nodes.map((nd) => nd.y ?? 50);
      const y0 = Math.min(...ys);
      const used = ((Math.max(...ys) - y0) / 100) * span;
      // boxes are as wide as their longest word wants (84 to 100), but never wider than the room to a neighbour on the same row
      const want = Math.min(100, Math.max(84, ...p.nodes.map((nd) => Math.max(...T(nd.label).split(/\s+/).map((w) => w.length)) * 6.3 + 14)));
      let fit = want;
      p.nodes.forEach((a, ai) => p.nodes.forEach((b, bi) => {
        if (bi <= ai || Math.abs(((a.y ?? 50) - (b.y ?? 50)) / 100) * span >= hh + 6) return;
        const d = Math.abs((a.x ?? 50) - (b.x ?? 50)) / 100;
        if (d > 0) fit = Math.min(fit, (d * (VW - 16) - 8) / (1 + d));
      }));
      nodeW = round ? 34 : Math.max(52, fit);
      p.nodes.forEach((node) => boxes.set(node.id, { id: node.id, x: 8 + nodeW / 2 + ((node.x ?? 50) / 100) * (VW - nodeW - 16), y: 10 + hh / 2 + (((node.y ?? 50) - y0) / 100) * span, w: nodeW, h: hh, round }));
      H = used + hh + 20;
    } else {
      // a chain: side by side while it fits, then row after row in a snake
      // a labelled arrow (»frisst«, »·4184«) needs its gap wide enough for the word
      const longest = Math.max(0, ...edges.map((e) => (e.label !== undefined ? T(e.label).length : 0)));
      const hgap = longest ? Math.min(96, Math.max(22, longest * 6.6 + 12)) : 22;
      // short words (A, B, 2x) fit narrow boxes, so up to five stay in one row; longer ones need up to 66
      const need = Math.min(66, Math.max(36, ...p.nodes.map((nd) => Math.max(T(nd.label).length * 6.3 + 16, nd.sub !== undefined ? T(nd.sub).length * 5.6 + 12 : 0, nd.icon ? 44 : 0))));
      let per = n <= 5 ? n : n <= 6 ? 3 : 4;
      while (per > 2 && (VW - 8 - hgap * (per - 1)) / per < need) per--;
      nodeW = Math.min(110, (VW - 8 - hgap * (per - 1)) / per);
      const vgap = 26;
      const rows = Math.ceil(n / per);
      p.nodes.forEach((node, i) => {
        const row = Math.floor(i / per);
        // odd rows run right to left, so the chain turns straight down at the end of a row
        const col = row % 2 ? per - 1 - (i % per) : i % per;
        const off = (VW - (per * nodeW + (per - 1) * hgap)) / 2;
        boxes.set(node.id, { id: node.id, x: off + nodeW / 2 + col * (nodeW + hgap), y: 6 + nodeH / 2 + row * (nodeH + vgap), w: nodeW, h: nodeH, round: false });
      });
      H = 12 + rows * nodeH + (rows - 1) * vgap;
    }
    return { boxes, H, nodeW };
  };
  // boxes with an icon or a second line get room for a two-line label when theirs needs it
  const baseH = Math.max(...p.nodes.map(tall));
  let laid = layout(baseH);
  const twoLines = p.nodes.some((nd) => (nd.sub !== undefined || !!nd.icon) && T(nd.label).length > charsOf(laid.nodeW));
  if (twoLines) laid = layout(baseH + 13);
  const { boxes, nodeW } = laid;
  let H = laid.H;
  // a label wider than the visible piece of a (mostly level) edge goes under the two boxes, where nothing covers it
  const under = new Map<number, [number, number]>();
  edges.forEach((e, i) => {
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    if (e.label === undefined || !a || !b) return;
    const [x1, y1] = edgePoint(a, b.x, b.y, 2);
    const [x2, y2] = edgePoint(b, a.x, a.y, 2);
    if (Math.abs(y2 - y1) > Math.abs(x2 - x1) * 0.6 || T(e.label).length * 6.3 + 10 <= Math.hypot(x2 - x1, y2 - y1)) return;
    let y = Math.max(a.y + a.h / 2, b.y + b.h / 2) + 14;
    // the way there and the way back each get a line of their own
    for (const [j] of under) if (edges[j].from === e.to && edges[j].to === e.from) y += 16;
    under.set(i, [(a.x + b.x) / 2, y]);
    H = Math.max(H, y + 6);
  });
  const chars = charsOf(nodeW);
  return (
    <Svg h={H}>
      {edges.map((e, i) => {
        const a = boxes.get(e.from);
        const b = boxes.get(e.to);
        if (!a || !b) return null;
        let [x1, y1] = edgePoint(a, b.x, b.y, 2);
        let [x2, y2] = edgePoint(b, a.x, a.y, (e.directed ?? directed) ? 4 : 2);
        // the label stands beside the line (on its upper side), so the line never runs through it
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        let nx = -(y2 - y1) / len;
        let ny = (x2 - x1) / len;
        // two arrows between the same nodes (multiply ⇄ factor) run side by side, each label on its own side
        const twin = edges.some((f) => f.from === e.to && f.to === e.from);
        if (twin) {
          [x1, y1, x2, y2] = [x1 - nx * 5, y1 - ny * 5, x2 - nx * 5, y2 - ny * 5];
          [nx, ny] = [-nx, -ny];
        } else if (ny > 0 || (ny === 0 && nx > 0)) [nx, ny] = [-nx, -ny];
        // along a (nearly) upright line the word stands to its side, anchored there, not centred on it
        const upright = Math.abs(nx) > 0.8;
        const mx = (x1 + x2) / 2 + nx * (upright ? 7 : 9);
        const my = (y1 + y2) / 2 + ny * 9;
        const anchor = upright ? (nx < 0 ? 'end' : 'start') : 'middle';
        return (
          <g key={i} className={e.tone ? `t-${e.tone}` : 'fig-edge'}>
            <path d={`M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`} fill="none" stroke="var(--edge, var(--tone))" strokeWidth={1.8} strokeDasharray={e.dashed ? '5 4' : undefined} strokeLinecap="round" />
            {(e.directed ?? directed) && <path d={head(x2, y2, Math.atan2(y2 - y1, x2 - x1), 7)} fill="none" stroke="var(--edge, var(--tone))" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
            {e.label !== undefined && (under.has(i) ? <text className="fig-halo fig-edge-label" x={under.get(i)![0]} y={under.get(i)![1]} textAnchor="middle">{svgText(e.label, locale)}</text> : <text className="fig-halo fig-edge-label" x={mx} y={my + 4} textAnchor={anchor}>{svgText(e.label, locale)}</text>)}
          </g>
        );
      })}
      {p.nodes.map((node, i) => {
        const b = boxes.get(node.id)!;
        const lines = wrap(T(node.label), chars, (node.sub !== undefined || node.icon) && !twoLines ? 1 : 2);
        const top = b.y - b.h / 2;
        let ty = top + (node.icon ? 22 : 0) + (b.h - (node.icon ? 22 : 0) - (node.sub !== undefined ? 14 : 0)) / 2 + 4 - (lines.length - 1) * 6.5;
        return (
          <g key={node.id} className={`${node.tone ? `t-${node.tone}` : 't-plain'} fig-pop`} style={{ animationDelay: `${i * 50}ms` }}>
            {b.round ? <circle cx={b.x} cy={b.y} r={b.w / 2} fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.8} /> : <rect x={b.x - b.w / 2} y={top} width={b.w} height={b.h} rx={10} fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.8} />}
            {node.icon && <text className="fig-emoji" x={b.x} y={top + 20} textAnchor="middle">{node.icon}</text>}
            {lines.map((l) => {
              const y = ty;
              ty += 13;
              const tight = !b.round && wordWidth(l, 12) > b.w - 8;
              return <text key={y} x={b.x} y={y} textAnchor="middle" textLength={tight ? b.w - 10 : undefined} lengthAdjust={tight ? 'spacingAndGlyphs' : undefined}>{svgText(l, locale)}</text>;
            })}
            {node.sub !== undefined && (() => {
              // a long second line is squeezed into its box rather than spilling out of the picture
              const sub = T(node.sub);
              const tight = !b.round && wordWidth(sub, 11) > b.w - 6;
              return <text className="fig-s" x={b.x} y={top + b.h - 8} textAnchor="middle" textLength={tight ? b.w - 8 : undefined} lengthAdjust={tight ? 'spacingAndGlyphs' : undefined}>{svgText(sub, locale)}</text>;
            })()}
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ urn
export function UrnScene({ p, locale }: SceneProps<'urn'>) {
  const balls = p.balls.flatMap((b, bi) => Array.from({ length: b.n }, () => bi));
  // shuffled the same way every time, so the picture does not sort the colours for the learner
  const rand = rng(balls.length * 31 + p.balls.length);
  for (let i = balls.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [balls[i], balls[j]] = [balls[j], balls[i]];
  }
  const per = balls.length > 24 ? 9 : balls.length > 12 ? 7 : 5;
  const r = per === 9 ? 8.5 : per === 7 ? 10.5 : 13;
  const rows = Math.max(1, Math.ceil(balls.length / per));
  // the jar's corners are rounded around the outermost balls, so none of them pokes through the glass
  const pad = 5;
  const R = r + pad;
  const innerW = per * (2 * r + 3) - 3 + 2 * pad;
  const left = (VW - innerW) / 2;
  const right = left + innerW;
  const top = 10;
  const bottom = top + Math.max(72, rows * (2 * r + 2) + 26);
  const labelled = p.balls.filter((b) => b.label !== undefined);
  const legendH = labelled.length ? 26 : 0;
  const H = bottom + 10 + legendH + (p.caption !== undefined ? 22 : 0);
  let lx = VW / 2 - labelled.reduce((s, b) => s + figureText(b.label, locale).length * 6.6 + 34, 0) / 2;
  return (
    <Svg h={H}>
      <path d={`M${left - 7} ${top} H${right + 7} M${left} ${top} V${bottom - R} a${R} ${R} 0 0 0 ${R} ${R} H${right - R} a${R} ${R} 0 0 0 ${R} ${-R} V${top}`} fill="none" stroke="var(--ink-3)" strokeWidth={2.5} strokeLinecap="round" />
      {balls.map((bi, i) => {
        const row = Math.floor(i / per);
        const col = i % per;
        const inRow = Math.min(per, balls.length - row * per);
        const cx = VW / 2 - ((inRow - 1) * (2 * r + 3)) / 2 + col * (2 * r + 3);
        const cy = bottom - pad - r - row * (2 * r + 2);
        return (
          <g key={i} className={`t-${p.balls[bi].tone} fig-pop`} style={{ animationDelay: `${i * 18}ms` }}>
            <circle cx={cx} cy={cy} r={r} fill="var(--tone)" />
            <circle cx={cx - r * 0.3} cy={cy - r * 0.32} r={r * 0.28} fill="#fff" opacity={0.45} />
          </g>
        );
      })}
      {labelled.map((b, i) => {
        const x = lx;
        lx += figureText(b.label, locale).length * 6.6 + 34;
        return (
          <g key={i} className={`t-${b.tone}`}>
            <circle cx={x + 7} cy={bottom + 22} r={6} fill="var(--tone)" />
            <text className="fig-s" x={x + 18} y={bottom + 26}>{svgText(b.label, locale)}</text>
          </g>
        );
      })}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={bottom + legendH + 24} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ scale
const niceStep = (span: number, target = 8) => {
  const raw = span / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
};

/** How a tick's number is written: plain, as a fraction with a fixed denominator, or as a power of ten. */
function TickNumber({ v, x, y, p, locale, anchor = 'middle', unit = '', cls = 'fig-s fig-num' }: { v: number; x: number; y: number; p: FigureOf<'scale'>; locale: string; anchor?: 'start' | 'middle' | 'end'; unit?: string; cls?: string }) {
  if (p.numbers === 'pow10') {
    return (
      <text className={cls} x={x} y={y} textAnchor={anchor}>
        10<tspan dy={-5} fontSize="0.78em">{figureText(v, locale)}</tspan>
        {unit && <tspan dy={5}>{unit}</tspan>}
      </text>
    );
  }
  if (p.denominator) {
    const k = Math.round(v * p.denominator);
    if (k % p.denominator !== 0) {
      // a small stacked fraction: numerator over denominator
      const w = 4 + 5.6 * Math.max(String(Math.abs(k)).length, String(p.denominator).length);
      const cx = anchor === 'start' ? x + w / 2 : anchor === 'end' ? x - w / 2 : x;
      return (
        <g className="fig-frac">
          <text className={cls} x={cx} y={y - 5} textAnchor="middle">{k < 0 ? `−${-k}` : k}</text>
          <path d={`M${cx - w / 2} ${y - 2.5} H${cx + w / 2}`} stroke="var(--ink-2)" strokeWidth={1} />
          <text className={cls} x={cx} y={y + 8} textAnchor="middle">{p.denominator}</text>
        </g>
      );
    }
  }
  const num = figureText(v, locale);
  if (unit && anchor === 'middle') {
    // the number stays centred under its tick; the unit hangs to the right, kept inside the picture
    const numW = num.length * 6.4;
    const left = Math.max(2, Math.min(x - numW / 2, VW - 3 - (num.length + unit.length) * 6.4));
    return <text className={cls} x={left} y={y} textAnchor="start">{num}{unit}</text>;
  }
  return <text className={cls} x={x} y={y} textAnchor={anchor}>{num}{unit}</text>;
}

/** The ticks of a scale and which of them carry a number. */
function scaleTicks(p: FigureOf<'scale'>, maxLabels: number) {
  const span = p.max - p.min || 1;
  const step = p.step ?? (p.denominator ? 1 / p.denominator : niceStep(span));
  const ticks: number[] = [];
  for (let v = Math.ceil(p.min / step - 1e-9) * step; v <= p.max + 1e-9 && ticks.length < 60; v += step) ticks.push(Math.round(v * 1e9) / 1e9);
  // not every tick gets a number when they stand close together
  // …and then every 2nd, 5th or 10th, never every 3rd
  const need = ticks.length / maxLabels;
  const every = [1, 2, 5, 10, 20, 50].find((n) => n >= need) ?? Math.ceil(need);
  const numbered = (i: number) => (p.numbers === 'none' ? false : p.numbers === 'ends' ? i === 0 || i === ticks.length - 1 : i % every === 0);
  const lastNumbered = ticks.map((_v, i) => i).filter(numbered).pop() ?? -1;
  return { ticks, every, numbered, lastNumbered };
}

/** An arc for a hop from a to b (screen coordinates along the axis), bulging away from the axis by h. */
function hopPath(a: number, b: number, base: number, h: number, vertical: boolean): { d: string; tip: string; top: [number, number] } {
  const mid = (a + b) / 2;
  // a quadratic curve; the arrow follows its tangent at the end, (end − control point)
  if (!vertical) return { d: `M${a} ${base} Q${mid} ${base - 2 * h} ${b} ${base}`, tip: head(b, base, Math.atan2(2 * h, b - mid), 7), top: [mid, base - h] };
  return { d: `M${base} ${a} Q${base + 2 * h} ${mid} ${base} ${b}`, tip: head(base, b, Math.atan2(b - mid, -2 * h), 7), top: [base + h, mid] };
}

export function ScaleScene({ p, locale }: SceneProps<'scale'>) {
  if (p.vertical) return <VerticalScale p={p} locale={locale} />;
  const X0 = 22;
  const X1 = VW - 22;
  const span = p.max - p.min || 1;
  const px = (v: number) => X0 + ((v - p.min) / span) * (X1 - X0);
  const { ticks, every, numbered, lastNumbered } = scaleTicks(p, p.denominator ? 12 : 9);
  const marks = [...p.marks].sort((a, b) => a.at - b.at);
  const levels: number[] = [];
  const lastEnd = [-Infinity, -Infinity, -Infinity];
  marks.forEach((m) => {
    const w = figureText(m.label, locale).length * 6.4 + 10;
    const x = px(m.at);
    // at the ends of the line the words start or stop at their mark instead of standing centred over it
    const left = x < 40 ? x - 4 : x > VW - 40 ? x - w : x - w / 2;
    const lvl = [0, 1, 2].find((l) => left > lastEnd[l]) ?? 0;
    lastEnd[lvl] = left + w;
    levels.push(lvl);
  });
  const lift = Math.max(0, ...levels);
  const hasRange = p.ranges.length > 0;
  const hasLabels = marks.some((m) => m.label !== undefined);
  const rangeNames = p.ranges.some((r) => r.label !== undefined);
  // hops: arcs above the line, as high as they are long (within limits), labels on top
  const allHops = p.jumps.map((j) => ({ j, h: Math.max(12, Math.min(34, Math.abs(px(j.to) - px(j.from)) * 0.32)) }));
  const hops = allHops.filter((x) => x.j.side !== 'below');
  const under = allHops.filter((x) => x.j.side === 'below');
  const hopSpace = hops.length ? Math.max(...hops.map((x) => x.h)) + (hops.some((x) => x.j.label !== undefined) ? 18 : 6) : 0;
  const underSpace = under.length ? Math.max(...under.map((x) => x.h)) + (under.some((x) => x.j.label !== undefined) ? 18 : 6) : 0;
  const axisY = (hasLabels ? 30 + lift * 17 : marks.length ? 18 : 8) + (hasRange ? 14 : 0) + hopSpace;
  const numH = p.numbers === 'none' ? 0 : p.denominator ? 26 : 19;
  const secondY = axisY + numH + 16;
  const below = numH + (p.second ? 18 : 0);
  const rangeY = axisY + below + 16;
  const endsY = axisY + below + 16 + (rangeNames ? 16 : 0);
  // a second rhythm hangs under the numbers (and under range names and ends)
  const underY = axisY + below + 6 + (rangeNames ? 16 : 0) + (p.ends ? 16 : 0);
  const H = axisY + below + 11 + (rangeNames ? 16 : 0) + (p.ends ? 16 : 0) + (under.length ? underSpace + 2 : 0);
  // a long unit ("10 Schritte") would run into the number before it: then it stands on a line of its own, below
  const prevNumbered = ticks.map((_v, i) => i).filter((i) => numbered(i) && i < lastNumbered).pop();
  const numW = (i: number) => figureText(ticks[i], locale).length * 6.4;
  const unitBelow = !!p.unit && p.unit !== '%' && p.numbers !== 'pow10' && prevNumbered !== undefined && !p.ends && !p.second && !rangeNames
    && Math.min(px(ticks[lastNumbered]) - numW(lastNumbered) / 2, VW - 3 - numW(lastNumbered) - (p.unit.length + 1) * 6.4) < px(ticks[prevNumbered]) + numW(prevNumbered) / 2 + 4;
  const unitAt = (i: number) => (p.unit && !unitBelow && i === lastNumbered ? ` ${p.unit}` : '');
  return (
    <Svg h={H + (unitBelow ? 14 : 0)}>
      {unitBelow && <text className="fig-s" x={X1 + 8} y={axisY + numH + 14} textAnchor="end">{p.unit}</text>}
      {p.ranges.map((r, i) => (
        <g key={i} className={tc(r.tone, i)}>
          <rect x={px(r.from)} y={axisY - 13} width={Math.max(2, px(r.to) - px(r.from))} height={12} rx={4} fill="var(--tone)" opacity={0.85} />
          {r.label !== undefined && <text className="fig-s fig-tone" x={(px(r.from) + px(r.to)) / 2} y={rangeY} textAnchor="middle">{svgText(r.label, locale)}</text>}
        </g>
      ))}
      <path d={`M${X0} ${axisY} H${X1}`} stroke="var(--ink-2)" strokeWidth={2} strokeLinecap="round" />
      {p.minor && ticks.slice(1).map((v, i) => Array.from({ length: p.minor! - 1 }, (_u, k) => {
        const x = px(ticks[i] + ((v - ticks[i]) * (k + 1)) / p.minor!);
        return <path key={`m${i}-${k}`} d={`M${x} ${axisY - 2.5} V${axisY + 2.5}`} stroke="var(--ink-3)" strokeWidth={1} />;
      }))}
      {ticks.map((v, i) => (
        <g key={v}>
          <path d={`M${px(v)} ${axisY - (i % every ? 3 : 5)} V${axisY + (i % every ? 3 : 5)}`} stroke="var(--ink-2)" strokeWidth={1.5} />
          {numbered(i) && <TickNumber v={v} x={px(v)} y={axisY + (p.denominator ? 21 : 19)} p={p} locale={locale} unit={unitAt(i)} />}
          {numbered(i) && p.second && (
            <text className="fig-s fig-num fig-second" x={px(v)} y={secondY} textAnchor="middle">
              {figureText(Math.round((v * p.second.factor + p.second.offset) * 1e6) / 1e6, locale)}
              {p.second.unit && i === lastNumbered ? ` ${p.second.unit}` : ''}
            </text>
          )}
        </g>
      ))}
      {p.second && <path d={`M${X0} ${axisY + numH + 4} H${X1}`} stroke="var(--line)" strokeWidth={1} strokeDasharray="2 3" />}
      {p.ends && (
        <>
          <text className="fig-s" x={X0 - 6} y={endsY} textAnchor="start">{svgText(p.ends[0], locale)}</text>
          <text className="fig-s" x={X1 + 6} y={endsY} textAnchor="end">{svgText(p.ends[1], locale)}</text>
        </>
      )}
      {hops.map(({ j, h }, i) => {
        const hop = hopPath(px(j.from), px(j.to), axisY - 2, h, false);
        return (
          <g key={`j${i}`} className={`${tc(j.tone, 0)} fig-pop`} style={{ animationDelay: `${150 + i * 110}ms` }}>
            <path d={hop.d} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" />
            <path d={hop.tip} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {j.label !== undefined && <text className="fig-s fig-tone fig-halo" x={hop.top[0]} y={hop.top[1] - 6} textAnchor="middle">{svgText(j.label, locale)}</text>}
          </g>
        );
      })}
      {under.length > 0 && <path d={`M${X0} ${underY} H${X1}`} stroke="var(--line-2)" strokeWidth={1} strokeDasharray="2 3" />}
      {under.map(({ j, h }, i) => {
        const hop = hopPath(px(j.from), px(j.to), underY + 1, -h, false);
        return (
          <g key={`u${i}`} className={`${tc(j.tone, 1)} fig-pop`} style={{ animationDelay: `${150 + (hops.length + i) * 110}ms` }}>
            <path d={hop.d} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" />
            <path d={hop.tip} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {j.label !== undefined && <text className="fig-s fig-tone fig-halo" x={hop.top[0]} y={hop.top[1] + 15} textAnchor="middle">{svgText(j.label, locale)}</text>}
          </g>
        );
      })}
      {marks.map((m, i) => {
        const x = px(m.at);
        const top = hasRange ? axisY - 16 : axisY - 3;
        const ly = top - 12 - levels[i] * 17 - hopSpace;
        return (
          <g key={i} className={`${tc(m.tone, 0)} fig-pop`} style={{ animationDelay: `${120 + i * 70}ms` }}>
            {(levels[i] > 0 || hopSpace > 0) && m.label !== undefined && <path d={`M${x} ${m.dot ? axisY - 7 : top - 9} V${ly + 5}`} stroke="var(--tone)" strokeWidth={1.2} />}
            {/* an interval end: a point on the line, filled if it belongs to the interval */}
            {m.dot ? <circle cx={x} cy={axisY} r={5.5} fill={m.dot === 'open' ? 'var(--surface)' : 'var(--tone)'} stroke="var(--tone)" strokeWidth={2.2} /> : <path d={`M${x} ${top} l-5.5 -9 h11 Z`} fill="var(--tone)" />}
            {m.label !== undefined && <text className="fig-halo" x={Math.min(VW - 4, Math.max(4, x))} y={ly} textAnchor={x < 40 ? 'start' : x > VW - 40 ? 'end' : 'middle'}>{svgText(m.label, locale)}</text>}
          </g>
        );
      })}
    </Svg>
  );
}

/** An upright scale: numbers on the left, marks and hops on the right (thermometer, depth, altitude). */
function VerticalScale({ p, locale }: SceneProps<'scale'>) {
  const top = p.ends ? 30 : 16;
  const Y0 = top;
  const Y1 = top + 220;
  const H = Y1 + (p.ends ? 30 : 16);
  const AX = p.second ? 150 : 128;
  const span = p.max - p.min || 1;
  const py = (v: number) => Y1 - ((v - p.min) / span) * (Y1 - Y0);
  const { ticks, every, numbered, lastNumbered } = scaleTicks(p, 11);
  // mark labels on the right, pushed apart when they stand too close
  const marks = [...p.marks].sort((a, b) => b.at - a.at);
  const ly: number[] = [];
  marks.forEach((m, i) => ly.push(Math.max(py(m.at) + 4, i ? ly[i - 1] + 16 : -Infinity)));
  const shift = Math.max(0, (ly.at(-1) ?? 0) - (H - 6));
  const hops = p.jumps.map((j) => ({ j, h: Math.max(10, Math.min(30, Math.abs(py(j.to) - py(j.from)) * 0.3)) }));
  const markX = AX + 14 + (hops.length ? Math.max(...hops.map((x) => x.h)) + 26 : 0);
  return (
    <Svg h={H}>
      {p.ranges.map((r, i) => (
        <g key={i} className={tc(r.tone, i)}>
          <rect x={AX - 7} y={py(r.to)} width={14} height={Math.max(2, py(r.from) - py(r.to))} rx={5} fill="var(--tone)" opacity={0.85} />
          {r.label !== undefined && <text className="fig-s fig-tone" x={AX - 46} y={(py(r.from) + py(r.to)) / 2 + 4} textAnchor="end">{svgText(r.label, locale)}</text>}
        </g>
      ))}
      <path d={`M${AX} ${Y0} V${Y1}`} stroke="var(--ink-2)" strokeWidth={2} strokeLinecap="round" />
      {p.minor && ticks.slice(1).map((v, i) => Array.from({ length: p.minor! - 1 }, (_u, k) => {
        const y = py(ticks[i] + ((v - ticks[i]) * (k + 1)) / p.minor!);
        return <path key={`m${i}-${k}`} d={`M${AX - 2.5} ${y} H${AX + 2.5}`} stroke="var(--ink-3)" strokeWidth={1} />;
      }))}
      {ticks.map((v, i) => (
        <g key={v}>
          <path d={`M${AX - (i % every ? 3 : 5)} ${py(v)} H${AX + (i % every ? 3 : 5)}`} stroke="var(--ink-2)" strokeWidth={1.5} />
          {numbered(i) && <TickNumber v={v} x={AX - 10} y={py(v) + 4} p={p} locale={locale} anchor="end" unit={p.unit && i === lastNumbered ? ` ${p.unit}` : ''} />}
          {numbered(i) && p.second && (
            <text className="fig-s fig-num fig-second" x={AX - 64} y={py(v) + 4} textAnchor="end">
              {figureText(Math.round((v * p.second.factor + p.second.offset) * 1e6) / 1e6, locale)}
              {p.second.unit && i === lastNumbered ? ` ${p.second.unit}` : ''}
            </text>
          )}
        </g>
      ))}
      {p.ends && (
        <>
          <text className="fig-s" x={AX} y={Y0 - 14} textAnchor="middle">{svgText(p.ends[1], locale)}</text>
          <text className="fig-s" x={AX} y={Y1 + 24} textAnchor="middle">{svgText(p.ends[0], locale)}</text>
        </>
      )}
      {hops.map(({ j, h }, i) => {
        const hop = hopPath(py(j.from), py(j.to), AX + 2, h, true);
        return (
          <g key={`j${i}`} className={`${tc(j.tone, 0)} fig-pop`} style={{ animationDelay: `${150 + i * 110}ms` }}>
            <path d={hop.d} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" />
            <path d={hop.tip} fill="none" stroke="var(--tone)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {j.label !== undefined && <text className="fig-s fig-tone fig-halo" x={hop.top[0] + 6} y={hop.top[1] + 4} textAnchor="start">{svgText(j.label, locale)}</text>}
          </g>
        );
      })}
      {marks.map((m, i) => {
        const y = py(m.at);
        const yl = ly[i] - shift;
        return (
          <g key={i} className={`${tc(m.tone, 0)} fig-pop`} style={{ animationDelay: `${120 + i * 70}ms` }}>
            <path d={`M${AX + 3} ${y} l9 -5.5 v11 Z`} fill="var(--tone)" />
            {m.label !== undefined && (
              <>
                {Math.abs(yl - 4 - y) > 2 || markX > AX + 16 ? <path d={`M${AX + 13} ${y} L${markX - 4} ${yl - 4}`} stroke="var(--tone)" strokeWidth={1.2} fill="none" /> : null}
                <text className="fig-halo" x={markX} y={yl} textAnchor="start">{svgText(m.label, locale)}</text>
              </>
            )}
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ forces
const DIRS: Record<string, number> = { right: 0, up: 90, left: 180, down: 270 };

export function ForcesScene({ p, locale }: SceneProps<'forces'>) {
  const cx = VW / 2;
  // a box grows with its name (»Wasser im Holz«), up to 120; a ball stays round
  const bodyText = p.body !== undefined ? figureText(p.body, locale) : '';
  const bw = p.shape === 'ball' ? Math.min(72, Math.max(52, bodyText.length * 6.8 + 14)) : Math.min(120, Math.max(66, bodyText.length * 6.8 + 16));
  const bh = p.shape === 'ball' ? bw : 46;
  const tilt = p.incline ?? 0;
  // sideways arrows and their words must stay inside the 320 wide picture: shorten all arrows alike until the
  // tightest one fits (its word beyond the tip included), but never below 40 %
  let fitK = 1;
  /** Arrow geometry around a body centred at (cx, y); `k` shortens all arrows alike. */
  const arrows = (y: number, k = fitK) =>
    p.arrows.map((a) => {
      const deg = typeof a.dir === 'number' ? a.dir : DIRS[a.dir];
      const ang = (-deg * Math.PI) / 180;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      // the body turns with the slope; the arrows start at its (turned) centre
      const rad = (tilt * Math.PI) / 180;
      const px = cx;
      const py = y + bh / 2;
      const ox = px + (cx - px) * Math.cos(-rad) - (y - py) * Math.sin(-rad);
      const oy = py + (cx - px) * Math.sin(-rad) + (y - py) * Math.cos(-rad);
      const body: Box = { id: 'b', x: cx, y, w: bw, h: bh, round: p.shape === 'ball' };
      const [sx, sy] = tilt ? [ox + ux * 6, oy + uy * 6] : edgePoint(body, cx + ux * 100, y + uy * 100, 0);
      const len = (30 + 26 * a.size + (tilt ? 20 : 0)) * k;
      const ex = (tilt ? ox : sx) + ux * len;
      const ey = (tilt ? oy : sy) + uy * len;
      const ly = ey + uy * 12 + 4 + (Math.abs(ux) < 0.35 ? (uy > 0 ? 4 : -4) : 0);
      return { a, ang, ux, sx, sy, ex, ey, ly };
    });
  // where the word does not fit beyond the tip of a long enough arrow, it goes above the arrow instead
  const above = p.arrows.map(() => false);
  arrows(0, 1).forEach((g, i) => {
    if (Math.abs(g.ux) <= 0.35) return;
    const word = figureText(g.a.label, locale).length * 6.8 + 8;
    const side = g.ux > 0 ? VW - 6 - g.sx : g.sx - 6;
    const len = Math.hypot(g.ex - g.sx, g.ey - g.sy);
    if (!len) return;
    above[i] = side - word < 0.6 * len * Math.abs(g.ux);
    fitK = Math.min(fitK, Math.max(0.4, (above[i] ? side : side - word) / Math.abs(g.ux) / len));
  });
  // long arrows straight up or down need more room than the usual 224 px
  const probe = arrows(0);
  const top = Math.min(-bh / 2, ...probe.map((g) => Math.min(g.ey - 10, g.ly - 13)));
  const bottom = Math.max(bh / 2 + 14, ...probe.map((g) => Math.max(g.ey + 10, g.ly + 5)));
  const cy = Math.max(112, 8 - top);
  const H = Math.max(224, cy + bottom + 8);
  return (
    <Svg h={H}>
      <g transform={tilt ? `rotate(${-tilt} ${cx} ${cy + bh / 2})` : undefined}>
        {(p.ground || tilt > 0) && (
          <>
            <path d={`M${cx - 130} ${cy + bh / 2 + 1} H${cx + 130}`} stroke="var(--ink-3)" strokeWidth={2.5} strokeLinecap="round" />
            {!tilt && Array.from({ length: 13 }, (_u, i) => <path key={i} d={`M${cx - 120 + i * 20} ${cy + bh / 2 + 3} l-8 9`} stroke="var(--line-2)" strokeWidth={1.5} />)}
          </>
        )}
        {p.shape === 'ball' ? <circle cx={cx} cy={cy} r={bw / 2} className="fig-body" /> : <rect x={cx - bw / 2} y={cy - bh / 2} width={bw} height={bh} rx={8} className="fig-body" />}
        {p.body !== undefined && <text x={cx} y={cy + 4.5} textAnchor="middle" transform={tilt ? `rotate(${tilt} ${cx} ${cy})` : undefined}>{svgText(p.body, locale)}</text>}
      </g>
      {tilt > 0 && <text className="fig-s" x={cx - 96} y={cy + bh / 2 + 16 + Math.tan((tilt * Math.PI) / 180) * 96}>{tilt}°</text>}
      {arrows(cy).map(({ a, ang, ux, sx, sy, ex, ey, ly }, i) => {
        const anchor = ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle';
        // a word that still does not fit moves inwards over its arrow (the halo keeps it readable)
        const word = figureText(a.label, locale).length * 6.8;
        const up = above[i];
        // above its arrow: centred on it, clear of the body, inside the picture
        const clear = ux > 0 ? Math.max((sx + ex) / 2, sx + word / 2 + 3) : Math.min((sx + ex) / 2, sx - word / 2 - 3);
        const mid = Math.min(Math.max(clear, 2 + word / 2), VW - 2 - word / 2);
        const tx = up ? mid : anchor === 'start' ? Math.min(ex + ux * 8, VW - 2 - word) : anchor === 'end' ? Math.max(ex + ux * 8, 2 + word) : Math.min(Math.max(ex, 2 + word / 2), VW - 2 - word / 2);
        return (
          <g key={i} className={`${tc(a.tone, i)} fig-pop`} style={{ animationDelay: `${100 + i * 90}ms` }}>
            <path d={`M${sx.toFixed(1)} ${sy.toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)}`} stroke="var(--tone)" strokeWidth={3.2} strokeLinecap="round" />
            <path d={head(ex, ey, ang, 9)} fill="none" stroke="var(--tone)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
            <text className="fig-halo fig-tone" x={tx} y={up ? Math.min(sy, ey) - 9 : ly} textAnchor={up ? 'middle' : anchor}>{svgText(a.label, locale)}</text>
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ circuit
type Part = Extract<FigureOf<'circuit'>['parts'][number], { kind: string }>;

/** One circuit symbol on a horizontal wire, centred at (x, y); the wire is drawn by the caller. */
function PartSymbol({ part, x, y, labelBelow, locale }: { part: Part; x: number; y: number; labelBelow?: boolean; locale: string }) {
  const s = { fill: 'var(--surface)', stroke: 'var(--ink)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const letter = (ch: string) => (
    <>
      <circle cx={x} cy={y} r={12} {...s} />
      <text className="fig-s fig-strong" x={x} y={y + 4} textAnchor="middle">{ch}</text>
    </>
  );
  let sym: ReactNode;
  switch (part.kind) {
    case 'resistor':
      sym = <rect x={x - 17} y={y - 7} width={34} height={14} rx={2} {...s} />;
      break;
    case 'lamp':
      sym = (
        <>
          <circle cx={x} cy={y} r={12} {...s} fill="var(--amber-soft)" />
          <path d={`M${x - 8.5} ${y - 8.5} l17 17 M${x + 8.5} ${y - 8.5} l-17 17`} {...s} />
        </>
      );
      break;
    case 'switch':
    case 'open-switch':
      sym = (
        <>
          <rect x={x - 15} y={y - 4} width={30} height={8} fill="var(--surface)" stroke="none" />
          <path d={part.kind === 'switch' ? `M${x - 14} ${y} L${x + 14} ${y - 0.01}` : `M${x - 14} ${y} L${x + 11} ${y - 14}`} {...s} />
          <circle cx={x - 14} cy={y} r={3} {...s} fill="var(--ink)" />
          <circle cx={x + 14} cy={y} r={3} {...s} fill="var(--ink)" />
        </>
      );
      break;
    case 'led':
      sym = (
        <>
          <rect x={x - 11} y={y - 4} width={22} height={8} fill="var(--surface)" stroke="none" />
          <path d={`M${x - 9} ${y - 10} v20 l17 -10 Z`} {...s} fill="var(--bad-soft)" />
          <path d={`M${x + 8} ${y - 10} v20`} {...s} />
          <path d={`M${x + 3} ${y - 15} l6 -7 m-5.5 0.5 h5.5 v5.5 M${x + 12} ${y - 12} l6 -7 m-5.5 0.5 h5.5 v5.5`} {...s} strokeWidth={1.4} fill="none" />
        </>
      );
      break;
    case 'capacitor':
      sym = (
        <>
          <rect x={x - 5} y={y - 4} width={10} height={8} fill="var(--surface)" stroke="none" />
          <path d={`M${x - 5} ${y - 13} v26 M${x + 5} ${y - 13} v26`} {...s} />
        </>
      );
      break;
    case 'coil':
      sym = (
        <>
          <rect x={x - 18} y={y - 4} width={36} height={8} fill="var(--surface)" stroke="none" />
          <path d={`M${x - 18} ${y} a4.5 6 0 0 1 9 0 a4.5 6 0 0 1 9 0 a4.5 6 0 0 1 9 0 a4.5 6 0 0 1 9 0`} {...s} fill="none" />
        </>
      );
      break;
    case 'diode':
    case 'diode-reverse': {
      // a triangle against a bar; along the top wire the current runs left to right, so forward points right
      const f = part.kind === 'diode' ? 1 : -1;
      sym = (
        <>
          <rect x={x - 11} y={y - 4} width={22} height={8} fill="var(--surface)" stroke="none" />
          <path d={`M${x - 9 * f} ${y - 10} v20 l${17 * f} -10 Z`} {...s} />
          <path d={`M${x + 8 * f} ${y - 10} v20`} {...s} />
        </>
      );
      break;
    }
    case 'fuse':
      // a narrow box with the wire running through it
      sym = (
        <>
          <rect x={x - 16} y={y - 6} width={32} height={12} rx={2} {...s} />
          <path d={`M${x - 16} ${y} H${x + 16}`} {...s} strokeWidth={1.6} />
        </>
      );
      break;
    case 'ammeter':
      sym = letter('A');
      break;
    case 'voltmeter':
      sym = letter('V');
      break;
    case 'motor':
      sym = letter('M');
      break;
  }
  return (
    <g>
      {sym}
      {part.label !== undefined && <text className="fig-halo" x={x} y={labelBelow ? y + 28 : y - (part.kind === 'led' ? 27 : 19)} textAnchor="middle">{svgText(part.label, locale)}</text>}
    </g>
  );
}

export function CircuitScene({ p, locale }: SceneProps<'circuit'>) {
  const L = 34;
  const R = VW - 34;
  const TOP = 40;
  const branches = Math.max(1, ...p.parts.map((x) => ('parallel' in x ? x.parallel.length : 1)));
  // a lower branch carries its label below the symbol: leave room so it stays clear of the next branch
  const BR = p.parts.some((x) => 'parallel' in x && x.parallel.some((q, i) => i > 0 && q.label !== undefined)) ? 60 : 46;
  // source: none – a bare loop, e.g. two resistors in parallel on their own
  const bare = p.source === 'none';
  const BOTTOM = TOP + 68 + (branches - 1) * BR;
  const wire = { fill: 'none', stroke: 'var(--ink)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const slot = (R - L) / p.parts.length;
  const bx = VW / 2;
  return (
    <Svg h={BOTTOM + (p.source !== undefined && !bare ? 40 : 22)}>
      <path d={`M${L} ${TOP} H${R} V${BOTTOM} H${L} Z`} {...wire} />
      {!bare && (
        <>
          {p.ac ? (
            <>
              {/* an alternating source: a circle with one period of a sine wave */}
              <circle cx={bx} cy={BOTTOM} r={13} {...wire} fill="var(--surface)" strokeWidth={2.2} />
              <path d={`M${bx - 8} ${BOTTOM} q4 -9 8 0 q4 9 8 0`} {...wire} strokeWidth={2} />
            </>
          ) : (
            <>
              {/* the source sits in the bottom wire: a long and a short plate */}
              <rect x={bx - 7} y={BOTTOM - 5} width={14} height={10} fill="var(--surface)" />
              <path d={`M${bx - 5} ${BOTTOM - 15} v30`} {...wire} strokeWidth={2.4} />
              <path d={`M${bx + 5} ${BOTTOM - 8} v16`} {...wire} strokeWidth={4} />
              <text className="fig-s" x={bx - 14} y={BOTTOM - 10} textAnchor="end">+</text>
              <text className="fig-s" x={bx + 14} y={BOTTOM - 10} textAnchor="start">−</text>
            </>
          )}
          {p.source !== undefined && <text className="fig-strong" x={bx} y={BOTTOM + 32} textAnchor="middle">{svgText(p.source, locale)}</text>}
        </>
      )}
      {p.parts.map((x, i) => {
        const cx = L + slot * (i + 0.5);
        if (!('parallel' in x)) return <PartSymbol key={i} part={x} x={cx} y={TOP} locale={locale} />;
        const half = Math.min(46, slot / 2 - 8);
        return (
          <g key={i}>
            <path d={`M${cx - half} ${TOP} V${TOP + (x.parallel.length - 1) * BR} M${cx + half} ${TOP} V${TOP + (x.parallel.length - 1) * BR}`} {...wire} />
            {x.parallel.map((part, bi) => (
              <g key={bi}>
                {bi > 0 && <path d={`M${cx - half} ${TOP + bi * BR} H${cx + half}`} {...wire} />}
                <PartSymbol part={part} x={cx} y={TOP + bi * BR} labelBelow={bi > 0} locale={locale} />
              </g>
            ))}
            <circle cx={cx - half} cy={TOP} r={3.2} fill="var(--ink)" />
            <circle cx={cx + half} cy={TOP} r={3.2} fill="var(--ink)" />
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ atom
export function AtomScene({ p, locale }: SceneProps<'atom'>) {
  const R0 = 38;
  const DR = p.shells.length > 4 ? 17 : 21;
  const outer = R0 + (p.shells.length - 1) * DR;
  const size = 2 * outer + 30;
  const c = size / 2;
  const extra = (p.nucleus !== undefined ? 20 : 0) + (p.caption !== undefined ? 18 : 0);
  return (
    <Svg w={Math.max(size, 200)} h={size + extra} max={Math.min(380, Math.max(size, 200) * 1.25)}>
      <g transform={`translate(${Math.max(0, (200 - size) / 2)} 0)`}>
        {p.shells.map((n, si) => {
          const r = R0 + si * DR;
          const last = si === p.shells.length - 1;
          return (
            <g key={si} className={`fig-orbit ${si % 2 ? 'rev' : ''}`} style={{ transformOrigin: `${c}px ${c}px`, animationDuration: `${26 + si * 12}s` }}>
              <circle cx={c} cy={c} r={r} fill="none" stroke="var(--line-2)" strokeWidth={1.5} />
              {Array.from({ length: n }, (_u, i) => {
                const a = (i / n) * TAU + si * 0.6;
                return <circle key={i} className={last ? 't-b' : 't-a'} cx={c + r * Math.sin(a)} cy={c - r * Math.cos(a)} r={n > 12 ? 3.6 : 4.8} fill="var(--tone)" />;
              })}
            </g>
          );
        })}
        <circle cx={c} cy={c} r={23} className="fig-nucleus" />
        <text className="fig-strong" x={c} y={c + 5} textAnchor="middle">
          {p.symbol}
          {p.charge && <tspan dy={-7} fontSize={10}>{p.charge}</tspan>}
        </text>
      </g>
      {p.nucleus !== undefined && <text className="fig-s" x={Math.max(size, 200) / 2} y={size + 12} textAnchor="middle">{svgText(p.nucleus, locale)}</text>}
      {p.caption !== undefined && <text className="fig-cap" x={Math.max(size, 200) / 2} y={size + extra - 4} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ molecule
/** Element colours after the usual ball-and-stick scheme, softened for both themes. */
const ELEMENT: Record<string, { fill: string; ink: string; r: number }> = {
  H: { fill: '#f1f1f4', ink: '#2a2a30', r: 13 },
  C: { fill: '#3f3f48', ink: '#ffffff', r: 17 },
  O: { fill: '#e5484d', ink: '#ffffff', r: 17 },
  N: { fill: '#3b6ef5', ink: '#ffffff', r: 17 },
  S: { fill: '#e8b10e', ink: '#2a2a30', r: 18 },
  P: { fill: '#f08a24', ink: '#2a2a30', r: 18 },
  F: { fill: '#7bd88f', ink: '#16321c', r: 15 },
  Cl: { fill: '#34b56a', ink: '#ffffff', r: 18 },
  Br: { fill: '#a3452c', ink: '#ffffff', r: 19 },
  Na: { fill: '#9b6cf0', ink: '#ffffff', r: 18 },
  K: { fill: '#8b5cf6', ink: '#ffffff', r: 19 },
  Mg: { fill: '#3fae8f', ink: '#ffffff', r: 18 },
  Ca: { fill: '#6b7f99', ink: '#ffffff', r: 19 },
  Fe: { fill: '#c2703d', ink: '#ffffff', r: 18 },
};
const elementOf = (el: string) => ELEMENT[el] ?? { fill: '#8a8a94', ink: '#ffffff', r: 17 };

export function MoleculeScene({ p, locale }: SceneProps<'molecule'>) {
  const m = moleculeOf(p);
  if (!m) return null;
  const xs = m.atoms.map((a) => a.x);
  const ys = m.atoms.map((a) => a.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const B = Math.min(52, (VW - 70) / Math.max(1, spanX), 150 / Math.max(1, spanY));
  const W = Math.max(150, spanX * B + 64);
  const H0 = spanY * B + 60;
  const X = (a: { x: number }) => W / 2 + (a.x - (Math.max(...xs) + Math.min(...xs)) / 2) * B;
  const Y = (a: { y: number }) => H0 / 2 + (a.y - (Math.max(...ys) + Math.min(...ys)) / 2) * B;
  return (
    <Svg w={W} h={H0 + (p.caption !== undefined ? 20 : 0)} max={Math.min(400, W * 1.35)}>
      {m.bonds.map(([i, j, order], bi) => {
        const a = m.atoms[i];
        const b = m.atoms[j];
        const dx = X(b) - X(a);
        const dy = Y(b) - Y(a);
        const d = Math.hypot(dx, dy) || 1;
        const nx = -dy / d;
        const ny = dx / d;
        const offs = order === 1 ? [0] : order === 2 ? [-3.4, 3.4] : [-5.6, 0, 5.6];
        return offs.map((o) => <path key={`${bi}-${o}`} d={`M${X(a) + nx * o} ${Y(a) + ny * o} L${X(b) + nx * o} ${Y(b) + ny * o}`} stroke="var(--ink-2)" strokeWidth={order === 1 ? 4 : 3} strokeLinecap="round" />);
      })}
      {m.atoms.map((a, i) => {
        const e = elementOf(a.el);
        return (
          <g key={i} className="fig-pop" style={{ animationDelay: `${i * 40}ms` }}>
            <circle cx={X(a)} cy={Y(a)} r={e.r} fill={e.fill} stroke="var(--line-2)" strokeWidth={1} />
            <circle cx={X(a) - e.r * 0.32} cy={Y(a) - e.r * 0.34} r={e.r * 0.26} fill="#fff" opacity={0.3} />
            <text x={X(a)} y={Y(a) + 4.5} textAnchor="middle" style={{ fill: e.ink }} className="fig-strong">{a.el}</text>
            {a.charge && <text className="fig-halo fig-strong" x={X(a) + e.r + 1} y={Y(a) - e.r + 5}>{a.charge}</text>}
          </g>
        );
      })}
      {p.caption !== undefined && <text className="fig-cap" x={W / 2} y={H0 + 14} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ beaker
export function BeakerScene({ p, locale }: SceneProps<'beaker'>) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const n = p.vessels.length;
  const bw = n > 3 ? 58 : 72;
  const bh = 96;
  const hasLabel = p.vessels.some((v) => v.label !== undefined);
  const hasCap = p.vessels.some((v) => v.caption !== undefined);
  // long names and captions push the vessels apart; when even that is not enough, every other caption drops a line
  const wordW = (v: FigureLabel | undefined) => (v === undefined ? 0 : figureText(v, locale).length * 6.4);
  const need = Math.max(0, ...p.vessels.slice(1).map((v, i) => Math.max(wordW(p.vessels[i].caption) + wordW(v.caption), wordW(p.vessels[i].label) + wordW(v.label)) / 2 + 10 - bw));
  const room = n > 1 ? (VW - 8 - n * bw) / (n - 1) : 0;
  const gap = Math.min(room, Math.max(n > 3 ? 18 : 26, need));
  const stagger = n > 1 && need > room;
  const top = hasLabel ? 24 : 8;
  let x = (VW - n * bw - (n - 1) * gap) / 2;
  return (
    <Svg h={top + bh + (hasCap ? 30 + (stagger ? 15 : 0) : 10)}>
      {p.vessels.map((v, vi) => {
        const x0 = x;
        x += bw + gap;
        const level = Math.max(v.level, ...v.layers.map((q) => q.level));
        const lh = (bh - 10) * level;
        const ly = top + bh - 3 - lh;
        const yAt = (l: number) => top + bh - 3 - (bh - 10) * l;
        const inner = `M${x0 + 4} ${top} H${x0 + bw - 4} V${top + bh - 12} a9 9 0 0 1 -9 9 H${x0 + 13} a9 9 0 0 1 -9 -9 Z`;
        const rand = rng(vi * 97 + 13);
        const dots = v.particles.flatMap((q, qi) => Array.from({ length: q.n }, (_u, i) => ({ tone: q.tone, key: `${qi}-${i}` })));
        return (
          <g key={vi} className={tc(v.tone, 4)}>
            {v.layers.length > 0 ? (
              <>
                <clipPath id={`${uid}b${vi}`}><path d={inner} /></clipPath>
                {v.layers.map((q, qi) => {
                  const y1 = yAt(q.level);
                  const y0 = qi ? yAt(v.layers[qi - 1].level) : top + bh;
                  return (
                    <g key={`ly${qi}`} className={tc(q.tone, qi + 3)}>
                      <rect x={x0} y={y1} width={bw} height={y0 - y1} fill="var(--tone)" opacity={0.42} clipPath={`url(#${uid}b${vi})`} />
                      <path d={`M${x0 + 4} ${y1} H${x0 + bw - 4}`} stroke="var(--tone)" strokeWidth={2} />
                      {q.label !== undefined && y0 - y1 >= 13 && <text className="fig-s fig-halo" x={x0 + bw / 2} y={(y0 + y1) / 2 + 4} textAnchor="middle">{svgText(q.label, locale)}</text>}
                    </g>
                  );
                })}
              </>
            ) : (
              <>
                {lh > 0 && <path d={`M${x0 + 4} ${ly} H${x0 + bw - 4} V${top + bh - 12} a9 9 0 0 1 -9 9 H${x0 + 13} a9 9 0 0 1 -9 -9 Z`} fill="var(--tone)" opacity={0.3} />}
                {lh > 0 && <path d={`M${x0 + 4} ${ly} H${x0 + bw - 4}`} stroke="var(--tone)" strokeWidth={2} />}
              </>
            )}
            {dots.map((d) => (
              <circle key={d.key} className={`t-${d.tone}`} cx={x0 + 12 + rand() * (bw - 24)} cy={ly + 8 + rand() * Math.max(1, lh - 18)} r={4.2} fill="var(--tone)" stroke="var(--surface)" strokeWidth={1} />
            ))}
            <path d={`M${x0 - 3} ${top} h6 v${bh - 12} a10 10 0 0 0 10 10 h${bw - 26} a10 10 0 0 0 10 -10 v${-(bh - 12)} h6`} fill="none" stroke="var(--ink-2)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            {v.label !== undefined && <text x={x0 + bw / 2} y={top - 9} textAnchor="middle">{svgText(v.label, locale)}</text>}
            {v.caption !== undefined && <text className="fig-cap" x={Math.max(4 + wordW(v.caption) / 2, Math.min(VW - 4 - wordW(v.caption) / 2, x0 + bw / 2))} y={top + bh + 20 + (stagger && vi % 2 ? 15 : 0)} textAnchor="middle">{svgText(v.caption, locale)}</text>}
          </g>
        );
      })}
    </Svg>
  );
}

// ------------------------------------------------------------------ plot
export function PlotScene({ p, locale }: SceneProps<'plot'>) {
  const named = p.fns.map((f, i) => ({ f, i })).filter(({ f }) => f.label !== undefined);
  const LEG = 13;
  // without numbers the y axis needs no room for them; without axes nothing does
  const nums = p.axes && p.numbers;
  const X0 = nums ? 36 : p.axes ? 16 : 10;
  const X1 = VW - 12;
  const Y0 = named.length ? 30 : 12;
  const Y1 = Y0 + 184;
  let legX = X0 + 2;
  const legend = named.map(({ f, i }) => {
    const text = figureText(f.label, locale);
    const x = legX;
    legX += 19 + text.length * 6.2 + 14;
    return { x, text, cls: tc(f.tone, i), dashed: f.dashed };
  });
  const [xa, xb] = p.x;
  const [ya, yb] = p.y;
  // a sketch without axes keeps one scale for x and y, so a round table stays round
  const kx = (X1 - X0) / (xb - xa);
  const ky = (Y1 - Y0) / (yb - ya);
  const k = Math.min(kx, ky);
  const ox = p.axes ? 0 : (X1 - X0 - k * (xb - xa)) / 2;
  const oy = p.axes ? 0 : (Y1 - Y0 - k * (yb - ya)) / 2;
  const px = (x: number) => (p.axes ? X0 + (x - xa) * kx : X0 + ox + (x - xa) * k);
  const py = (y: number) => (p.axes ? Y1 - (y - ya) * ky : Y1 - oy - (y - ya) * k);
  const sx = niceStep(xb - xa, 6);
  const sy = niceStep(yb - ya, 5);
  const ticks = (a: number, b: number, s: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9 && out.length < 30; v += s) out.push(Math.round(v * 1e9) / 1e9);
    return out;
  };
  const xt = ticks(xa, xb, sx);
  const yt = ticks(ya, yb, sy);
  const ax = ya <= 0 && yb >= 0 ? py(0) : Y1;
  const ay = xa <= 0 && xb >= 0 ? px(0) : X0;
  const curve = (expr: string): string => {
    let d = '';
    let pen = false;
    const N = 140;
    for (let i = 0; i <= N; i++) {
      const x = xa + ((xb - xa) * i) / N;
      let y = NaN;
      try {
        y = plotValue(expr, x);
      } catch {
        /* a gap in the curve */
      }
      if (!Number.isFinite(y) || y < ya - (yb - ya) * 2 || y > yb + (yb - ya) * 2) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${px(x).toFixed(1)} ${py(y).toFixed(1)} `;
      pen = true;
    }
    return d;
  };
  const area = (a: FigureOf<'plot'>['areas'][number]): string => {
    const N = 60;
    const base = py(Math.min(Math.max(0, ya), yb));
    let d = `M${px(a.from).toFixed(1)} ${base.toFixed(1)} `;
    for (let i = 0; i <= N; i++) {
      const x = a.from + ((a.to - a.from) * i) / N;
      let y = 0;
      try {
        y = plotValue(a.expr, x);
      } catch {
        /* skip */
      }
      if (Number.isFinite(y)) d += `L${px(x).toFixed(1)} ${py(Math.min(yb, Math.max(ya, y))).toFixed(1)} `;
    }
    return `${d}L${px(a.to).toFixed(1)} ${base.toFixed(1)} Z`;
  };
  // a label stands right of its point; where it would run into the next label there, it stands left instead
  const spots = p.points.map((q) => {
    const x = px(q.x);
    const w = q.label === undefined ? 0 : wordWidth(figureText(q.label, locale), 12);
    return { x, y: py(q.y), w, left: x > X1 - 50 };
  });
  spots.forEach((a, i) => {
    if (!a.w || a.left || a.x - 12 - a.w < 2) return;
    if (spots.some((b, j) => j !== i && b.w && !b.left && b.x > a.x && a.x + 8 + a.w > b.x + 6 && Math.abs(a.y - b.y) < 12)) a.left = true;
  });
  // and where a curve, a line or an axis would strike a label out, it moves to a free spot around its point
  const curves = p.fns.map((f) => curve(f.expr));
  const strokes: Seg[] = p.lines.map((l): Seg => [px(l.from[0]), py(l.from[1]), px(l.to[0]), py(l.to[1])]);
  for (const d of curves) {
    let at: [number, number] | null = null;
    for (const [, cmd, sx1, sy1] of d.matchAll(/([ML])(\S+) (\S+)/g)) {
      const to: [number, number] = [Number(sx1), Number(sy1)];
      if (cmd === 'L' && at) strokes.push([at[0], at[1], to[0], to[1]]);
      at = to;
    }
  }
  const axes: Seg[] = p.axes ? [[X0, ax, X1, ax], [ay, Y0, ay, Y1]] : [];
  const taken: TextBox[] = p.axes && p.yLabel !== undefined ? [textBox({ x: X0 + 6, y: Y0 + 10, anchor: 'start' }, wordWidth(figureText(p.yLabel, locale), 11))] : [];
  // the numbers along the y axis, for a label that would move left of it
  if (nums) for (const v of yt) taken.push(textBox({ x: X0 - 6, y: py(v) + 4, anchor: 'end' }, wordWidth(figureText(v, locale), 11)));
  for (const c of p.circles) if (c.label !== undefined) taken.push(textBox({ x: px(c.x), y: Math.max(Y0 + 4, py(c.y) - c.r * (p.axes ? ky : k) - 6), anchor: 'middle' }, wordWidth(figureText(c.label, locale), 11)));
  const free = (options: Spot[], w: number, self?: number): Spot => {
    let best = options[0];
    let least = Infinity;
    options.forEach((o, rank) => {
      const q = textBox(o, w);
      let cost = rank * 0.8;
      for (const g of strokes) cost += runThrough(g, q);
      for (const g of axes) cost += runThrough(g, q) / 2;
      for (const t of taken) if (Math.min(q.r, t.r) > Math.max(q.l, t.l) - 2 && Math.min(q.b, t.b) > Math.max(q.t, t.t)) cost += 60;
      spots.forEach((m, j) => {
        if (j !== self && m.x > q.l - 4 && m.x < q.r + 4 && m.y > q.t - 4 && m.y < q.b + 4) cost += 25;
      });
      if (q.l < 1 || q.r > VW - 1 || q.b > (p.axes ? Y1 - 1 : Y1 + 8) || q.t < (named.length ? Y0 - 8 : 0)) cost += 60;
      if (cost < least - 1e-6) {
        least = cost;
        best = o;
      }
    });
    taken.push(textBox(best, w));
    return best;
  };
  const pointLabels = spots.map((a, i): Spot | null => {
    if (!a.w) return null;
    const right: Spot = { x: a.x + 8, y: a.y - 8, anchor: 'start' };
    const left: Spot = { x: a.x - 8, y: a.y - 8, anchor: 'end' };
    return free([...(a.left ? [left, right] : [right, left]), { x: a.x + 8, y: a.y + 17, anchor: 'start' }, { x: a.x - 8, y: a.y + 17, anchor: 'end' }, { x: a.x, y: a.y - 11, anchor: 'middle' }, { x: a.x, y: a.y + 20, anchor: 'middle' }], a.w, i);
  });
  const lineLabels = p.lines.map((l): Spot | null => {
    if (l.label === undefined) return null;
    const x = (px(l.from[0]) + px(l.to[0])) / 2;
    const y = (py(l.from[1]) + py(l.to[1])) / 2;
    return free([{ x: x + 6, y: y - 6, anchor: 'start' }, { x: x - 6, y: y - 6, anchor: 'end' }, { x: x + 6, y: y + 15, anchor: 'start' }, { x: x - 6, y: y + 15, anchor: 'end' }, { x, y: y - 6, anchor: 'middle' }, { x, y: y + 15, anchor: 'middle' }], wordWidth(figureText(l.label, locale), 12));
  });
  const clip = `fig-clip-${Math.round(xa * 7 + xb * 13 + ya * 17 + yb * 19 + p.fns.length * 23 + p.points.length)}`;
  return (
    <Svg h={Y1 + (p.xLabel !== undefined && p.axes ? (nums ? 40 : 26) : nums ? 26 : 10)}>
      <defs>
        <clipPath id={clip}><rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} /></clipPath>
      </defs>
      {p.axes && p.grid && xt.map((v) => <path key={`gx${v}`} d={`M${px(v)} ${Y0} V${Y1}`} stroke="var(--grid)" strokeWidth={1} />)}
      {p.axes && p.grid && yt.map((v) => <path key={`gy${v}`} d={`M${X0} ${py(v)} H${X1}`} stroke="var(--grid)" strokeWidth={1} />)}
      {p.axes && (
        <g>
          <path d={`M${X0} ${ax} H${X1 + 4} M${ay} ${Y1} V${Y0 - 4}`} stroke="var(--axis)" strokeWidth={1.6} strokeLinecap="round" />
          {/* qualitative axes carry arrow heads instead of numbers */}
          {!p.numbers && <path d={`${head(X1 + 4, ax, 0, 6)} ${head(ay, Y0 - 4, -Math.PI / 2, 6)}`} fill="none" stroke="var(--axis)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
          {p.yBreak && <path d={`M${ay - 6} ${Y1 - 12} l4 -3 l4 6 l4 -3`} fill="none" stroke="var(--axis)" strokeWidth={1.6} strokeLinejoin="round" style={{ paintOrder: 'stroke' }} />}
        </g>
      )}
      {nums && xt.map((v) => (Math.abs(v) < 1e-9 && ay !== X0 ? null : <text key={`tx${v}`} className="fig-s fig-num" x={px(v)} y={Y1 + 15} textAnchor={px(v) + figureText(v, locale).length * 3.4 > VW - 1 ? 'end' : 'middle'}>{svgText(v, locale)}</text>))}
      {nums && yt.map((v) => (Math.abs(v) < 1e-9 && ax !== Y1 ? null : <text key={`ty${v}`} className="fig-s fig-num" x={X0 - 6} y={py(v) + 4} textAnchor="end">{svgText(v, locale)}</text>))}
      {p.axes && p.xLabel !== undefined && <text className="fig-s" x={nums ? (X0 + X1) / 2 : X1} y={Y1 + (nums ? 33 : 18)} textAnchor={nums ? 'middle' : 'end'}>{svgText(p.xLabel, locale)}</text>}
      <g clipPath={`url(#${clip})`}>
        {p.areas.map((a, i) => <path key={`a${i}`} className={tc(a.tone, i)} d={area(a)} fill="var(--tone)" opacity={0.22} />)}
        {/* a dashed curve keeps its dashes: the drawing animation would replace them with its own */}
        {p.fns.map((f, i) => <path key={`f${i}`} className={`${tc(f.tone, i)}${f.dashed ? ' fig-fade' : ' fig-draw'}`} d={curves[i]} fill="none" stroke="var(--tone)" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={f.dashed ? '6 5' : undefined} pathLength={f.dashed ? undefined : 1} />)}
        {p.lines.map((l, i) => {
          const [x1, y1, x2, y2] = [px(l.from[0]), py(l.from[1]), px(l.to[0]), py(l.to[1])];
          return (
            <g key={`l${i}`} className={tc(l.tone, i + p.fns.length)}>
              <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke="var(--tone)" strokeWidth={2.4} strokeLinecap="round" strokeDasharray={l.dashed ? '5 4' : undefined} />
              {l.arrow && <path d={head(x2, y2, Math.atan2(y2 - y1, x2 - x1), 8)} fill="none" stroke="var(--tone)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          );
        })}
      </g>
      {/* after the curves, so a curve that starts in this corner does not strike the word out */}
      {p.axes && p.yLabel !== undefined && <text className="fig-s fig-halo" x={X0 + 6} y={Y0 + 10}>{svgText(p.yLabel, locale)}</text>}
      {p.lines.map((l, i) => {
        const at = lineLabels[i];
        return at && <text key={`ll${i}`} className={`fig-halo fig-tone ${tc(l.tone, i + p.fns.length)}`} x={at.x} y={at.y} textAnchor={at.anchor}>{svgText(l.label, locale)}</text>;
      })}
      {legend.map((f, i) => (
        <g key={`fl${i}`} className={f.cls}>
          <path d={`M${f.x} ${LEG - 4} h14`} stroke="var(--tone)" strokeWidth={2.6} strokeLinecap="round" strokeDasharray={f.dashed ? '4 3' : undefined} />
          <text className="fig-s fig-tone" x={f.x + 19} y={LEG}>{svgText(f.text, locale)}</text>
        </g>
      ))}
      {p.circles.map((c, i) => {
        const rx = c.r * (p.axes ? kx : k);
        const ry = c.r * (p.axes ? ky : k);
        // a ring is round in the data's own units; the label sits above it, inside the picture
        const ly = Math.max(Y0 + 4, py(c.y) - ry - 6);
        // a circle much larger than the picture (the earth under a horizon) is cut at its edge
        const spills = py(c.y) + ry > Y1 + 8 || py(c.y) - ry < Y0 - 12;
        return (
          <g key={`c${i}`} className={tc(c.tone, i + 1)}>
            <ellipse clipPath={spills ? `url(#${clip})` : undefined} cx={px(c.x)} cy={py(c.y)} rx={rx} ry={ry} fill="var(--tone)" fillOpacity={0.08} stroke="var(--tone)" strokeWidth={2} strokeDasharray={c.dashed ? '5 4' : undefined} />
            {c.label !== undefined && <text className="fig-s fig-halo fig-tone" x={Math.max(X0 + 4, Math.min(X1 - 4, px(c.x)))} y={ly} textAnchor="middle">{svgText(c.label, locale)}</text>}
          </g>
        );
      })}
      {p.points.map((q, i) => (
        <g key={`p${i}`} className={`${tc(q.tone, 0)} fig-pop`} style={{ animationDelay: `${Math.min(600, i * 25)}ms` }}>
          <circle cx={px(q.x)} cy={py(q.y)} r={4.4} fill="var(--tone)" stroke="var(--surface)" strokeWidth={1.5} />
          {pointLabels[i] && <text className="fig-halo" x={pointLabels[i].x} y={pointLabels[i].y} textAnchor={pointLabels[i].anchor}>{svgText(q.label, locale)}</text>}
        </g>
      ))}
    </Svg>
  );
}

// ------------------------------------------------------------------ net
export function NetScene({ p, locale }: SceneProps<'net'>) {
  const most = Math.max(...p.layers);
  const r = most > 6 ? 8 : 10;
  const vgap = most > 6 ? 21 : 27;
  const H0 = most * vgap + 14;
  const hasLabels = !!p.labels?.length;
  const xOf = (l: number) => 34 + (l * (VW - 68)) / (p.layers.length - 1);
  const yOf = (l: number, i: number) => H0 / 2 - ((p.layers[l] - 1) * vgap) / 2 + i * vgap;
  const marked = new Set(p.marked.map(([l, i]) => `${l}-${i}`));
  return (
    <Svg h={H0 + (hasLabels ? 22 : 0)}>
      {p.layers.slice(0, -1).map((count, l) =>
        Array.from({ length: count }, (_u, i) =>
          Array.from({ length: p.layers[l + 1] }, (_v, j) => {
            const hot = marked.has(`${l}-${i}`) && marked.has(`${l + 1}-${j}`);
            return <path key={`${l}-${i}-${j}`} d={`M${xOf(l)} ${yOf(l, i)} L${xOf(l + 1)} ${yOf(l + 1, j)}`} stroke={hot ? 'var(--topic)' : 'var(--ink-3)'} strokeWidth={hot ? 2 : 1} opacity={hot ? 0.9 : 0.28} />;
          }),
        ),
      )}
      {p.layers.map((count, l) =>
        Array.from({ length: count }, (_u, i) => (
          <circle key={`${l}-${i}`} className={`${marked.has(`${l}-${i}`) ? 't-a' : 't-plain'} fig-pop`} style={{ animationDelay: `${l * 90}ms` }} cx={xOf(l)} cy={yOf(l, i)} r={r} fill={marked.has(`${l}-${i}`) ? 'var(--tone)' : 'var(--tone-soft)'} stroke="var(--tone)" strokeWidth={1.8} />
        )),
      )}
      {p.labels?.map((label, l) => <text key={l} className="fig-cap" x={xOf(l)} y={H0 + 16} textAnchor={l === 0 ? 'start' : l === p.layers.length - 1 ? 'end' : 'middle'} dx={l === 0 ? -r - 14 : l === p.layers.length - 1 ? r + 14 : 0}>{svgText(label, locale)}</text>)}
    </Svg>
  );
}

// ------------------------------------------------------------------ venn
const SET_TONES = ['a', 'b', 'c'] as const;

export function VennScene({ p, locale }: SceneProps<'venn'>) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const three = p.sets.length === 3;
  const r = three ? 54 : 64;
  const top = 30;
  const circles = three
    ? [{ x: VW / 2 - 33, y: top + r }, { x: VW / 2 + 33, y: top + r }, { x: VW / 2, y: top + r + 56 }]
    : [{ x: VW / 2 - 40, y: top + r }, { x: VW / 2 + 40, y: top + r }];
  const outside = p.universe !== undefined || p.regions.some((g) => g.in.length === 0);
  const frame = { x: 10, y: 8, w: VW - 20, h: Math.max(...circles.map((c) => c.y)) + r + (three ? 30 : 16) - 8 };
  const H = frame.y + frame.h + (p.caption !== undefined ? 26 : 6);
  const labelPos = three
    ? [{ x: circles[0].x - r * 0.72, y: circles[0].y - r * 0.78, a: 'end' }, { x: circles[1].x + r * 0.72, y: circles[1].y - r * 0.78, a: 'start' }, { x: circles[2].x + r * 0.86, y: circles[2].y + r * 0.78, a: 'start' }]
    : [{ x: circles[0].x - r * 0.62, y: circles[0].y - r * 0.86, a: 'end' }, { x: circles[1].x + r * 0.62, y: circles[1].y - r * 0.86, a: 'start' }];
  // a long set name that would leave the picture is turned to run inwards from the edge
  for (const [i, lp] of labelPos.entries()) {
    const w = figureText(p.sets[i].label, locale).length * 7.6;
    const moved = lp.a === 'end' ? lp.x - w < 6 : lp.x + w > VW - 6;
    if (!moved) continue;
    Object.assign(lp, lp.a === 'end' ? { x: 6, a: 'start' } : { x: VW - 6, a: 'end' });
    // above the circles, so the name does not run across their outline
    if (i < 2) lp.y = Math.min(lp.y, top - 7);
  }
  // the frame's name sits bottom left; set names and it are kept free of region numbers
  const uni = { x: frame.x + 10, y: frame.y + frame.h - 9 };
  const box = (x: number, y: number, text: string, anchor: string) => {
    const w = text.length * 7.6;
    const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    return { x0: x0 - 8, x1: x0 + w + 8, y0: y - 20, y1: y + 12 };
  };
  const obstacles = [
    ...p.sets.map((set, i) => box(labelPos[i].x, labelPos[i].y, figureText(set.label, locale), labelPos[i].a)),
    ...(p.universe !== undefined ? [box(uni.x, uni.y, figureText(p.universe, locale), 'start')] : []),
  ];
  const inside = (x: number, y: number) => circles.map((c) => Math.hypot(x - c.x, y - c.y) < r);
  // the spot of a region farthest from every border – there its number stands
  const spot = (want: number[]) => {
    const key = [...new Set(want)].sort().join('');
    let best: [number, number] = [VW / 2, frame.y + 20];
    let room = -1;
    for (let y = frame.y + 6; y < frame.y + frame.h - 6; y += 4) {
      for (let x = frame.x + 6; x < frame.x + frame.w - 6; x += 4) {
        const ins = inside(x, y);
        if (ins.flatMap((v, i) => (v ? [i] : [])).join('') !== key) continue;
        if (obstacles.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) continue;
        const d = Math.min(...circles.map((c) => Math.abs(Math.hypot(x - c.x, y - c.y) - r)), x - frame.x, frame.x + frame.w - x, y - frame.y, frame.y + frame.h - y);
        if (d > room) [room, best] = [d, [x, y]];
      }
    }
    return best;
  };
  const marked = p.regions.filter((g) => g.marked);
  return (
    <Svg h={H}>
      <defs>
        {circles.map((c, i) => (
          <clipPath key={i} id={`${uid}c${i}`}><circle cx={c.x} cy={c.y} r={r} /></clipPath>
        ))}
        {marked.map((g, k) => (
          <mask key={k} id={`${uid}m${k}`}>
            <rect x={0} y={0} width={VW} height={H} fill="#fff" />
            {circles.map((c, i) => (g.in.includes(i) ? null : <circle key={i} cx={c.x} cy={c.y} r={r} fill="#000" />))}
          </mask>
        ))}
        <pattern id={`${uid}h`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={7} height={7} fill="var(--tone-mid)" />
          <line x1={0} y1={0} x2={0} y2={7} stroke="var(--tone)" strokeWidth={2.6} opacity={0.7} />
        </pattern>
      </defs>
      {outside && <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx={12} fill="var(--surface)" stroke="var(--line-2)" strokeWidth={1.5} />}
      {circles.map((c, i) => (
        <circle key={i} className={`${p.sets[i].tone ? `t-${p.sets[i].tone}` : `t-${SET_TONES[i]}`} fig-pop`} style={{ animationDelay: `${i * 80}ms` }} cx={c.x} cy={c.y} r={r} fill="var(--tone)" fillOpacity={0.12} />
      ))}
      {marked.map((g, k) => {
        let node: ReactNode = <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill={`url(#${uid}h)`} mask={`url(#${uid}m${k})`} />;
        for (const i of new Set(g.in)) node = <g clipPath={`url(#${uid}c${i})`}>{node}</g>;
        return <g key={k} className="t-accent">{node}</g>;
      })}
      {circles.map((c, i) => (
        <circle key={i} className={p.sets[i].tone ? `t-${p.sets[i].tone}` : `t-${SET_TONES[i]}`} cx={c.x} cy={c.y} r={r} fill="none" stroke="var(--tone)" strokeWidth={2} />
      ))}
      {p.sets.map((set, i) => (
        <text key={i} className={`fig-strong ${set.tone ? `t-${set.tone}` : `t-${SET_TONES[i]}`}`} x={labelPos[i].x} y={labelPos[i].y} textAnchor={labelPos[i].a as 'start' | 'end'} fill="var(--tone)">{svgText(set.label, locale)}</text>
      ))}
      {p.universe !== undefined && <text className="fig-s" x={uni.x} y={uni.y}>{svgText(p.universe, locale)}</text>}
      {p.regions.map((g, k) => {
        if (g.label === undefined) return null;
        const [x, y] = spot(g.in);
        return <text key={k} className="fig-halo fig-strong" x={x} y={y + 5} textAnchor="middle">{svgText(g.label, locale)}</text>;
      })}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 8} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}
