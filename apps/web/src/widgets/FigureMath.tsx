/**
 * Math and physics scenes of the figure widget: fraction pictures, the area model, base-ten
 * blocks, angles at a point and the lever. Same rules as FigureSvg.tsx: one coordinate width
 * (320), colours from the tone classes, nothing the task does not say.
 */
import { Fragment, type ReactNode } from 'react';
import { figureText, type FigureLabel, type FigureOf, type FigureScene } from '@lumen/engine';
import { inline } from '../lib/markdown.tsx';
import { svgText } from './svgText.tsx';
import { Svg, head, tc } from './FigureSvg.tsx';

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };
const VW = 320;
const TAU = Math.PI * 2;
const fmt = (v: number) => Math.round(v * 10) / 10;

function Rich({ v, locale, k = 'm' }: { v: FigureLabel | undefined; locale: string; k?: string }) {
  if (v === undefined) return null;
  return <>{inline(figureText(v, locale), k)}</>;
}

// ------------------------------------------------------------------ fractions
/** One circle or bar cut into equal parts, the first `shaded` of them coloured. */
function FractionShape({ it }: { it: FigureOf<'fractions'>['items'][number] }) {
  const n = it.parts;
  if (it.shape === 'bar') {
    const W = 200;
    const H = 34;
    const w = W / n;
    return (
      <svg className="frac-svg bar" viewBox={`-2 -2 ${W + 4} ${H + 4}`} aria-hidden="true" focusable="false">
        {Array.from({ length: n }, (_u, i) => (
          <rect key={i} x={i * w} y={0} width={w} height={H} rx={i === 0 || i === n - 1 ? 4 : 0} fill={i < it.shaded ? 'var(--tone-mid)' : 'var(--surface)'} stroke="var(--tone)" strokeWidth={1.6} />
        ))}
      </svg>
    );
  }
  const R = 46;
  const c = 50;
  const at = (k: number): [number, number] => [c + R * Math.cos(-Math.PI / 2 + (TAU * k) / n), c + R * Math.sin(-Math.PI / 2 + (TAU * k) / n)];
  return (
    <svg className="frac-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {n === 1 ? (
        <circle cx={c} cy={c} r={R} fill={it.shaded ? 'var(--tone-mid)' : 'var(--surface)'} stroke="var(--tone)" strokeWidth={1.8} />
      ) : (
        Array.from({ length: n }, (_u, k) => {
          const [x1, y1] = at(k);
          const [x2, y2] = at(k + 1);
          return <path key={k} d={`M${c} ${c} L${fmt(x1)} ${fmt(y1)} A${R} ${R} 0 0 1 ${fmt(x2)} ${fmt(y2)} Z`} fill={k < it.shaded ? 'var(--tone-mid)' : 'var(--surface)'} stroke="var(--tone)" strokeWidth={1.6} strokeLinejoin="round" />;
        })
      )}
    </svg>
  );
}

export function FractionsScene({ p, locale }: SceneProps<'fractions'>) {
  // bars compare best stacked, all the same width; circles stand side by side
  const stacked = p.items.length > 1 && p.items.every((it) => it.shape === 'bar');
  return (
    <div className={`fig-fracs ${stacked ? 'stacked' : ''}`}>
      {p.items.map((it, i) => (
        <Fragment key={i}>
          {i > 0 && p.sep && <span className="icons-sep">{p.sep}</span>}
          <div className={`frac-item ${it.shape} ${tc(it.tone, i)}`} style={{ animationDelay: `${i * 90}ms` }}>
            <FractionShape it={it} />
            {it.label !== undefined && <strong><Rich v={it.label} locale={locale} k={`fl${i}`} /></strong>}
          </div>
        </Fragment>
      ))}
      {p.caption !== undefined && <span className="dots-label"><Rich v={p.caption} locale={locale} /></span>}
    </div>
  );
}

// ------------------------------------------------------------------ area model
/** Widths in pixels proportional to the sizes, but none thinner than `min`. */
function spans(sizes: number[], total: number, min: number): number[] {
  const sum = sizes.reduce((s, x) => s + x, 0);
  let px = sizes.map((x) => (x / sum) * total);
  for (let pass = 0; pass < 4; pass++) {
    const thin = px.map((w) => w < min);
    if (!thin.some(Boolean)) break;
    const fixed = thin.filter(Boolean).length * min;
    const rest = sizes.reduce((s, x, i) => s + (thin[i] ? 0 : x), 0);
    px = sizes.map((x, i) => (thin[i] ? min : (x / rest) * (total - fixed)));
  }
  return px;
}

export function AreaScene({ p, locale }: SceneProps<'area'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const rowLabel = Math.max(0, ...p.rows.map((r) => T(r.label).length));
  const left = 10 + (rowLabel ? Math.min(80, rowLabel * 7 + 10) : 0);
  const colTotal = p.total?.cols !== undefined;
  const rowTotal = T(p.total?.rows);
  const top = (p.cols.some((c) => c.label !== undefined) ? 24 : 8) + (colTotal ? 24 : 0);
  const sx = p.cols.reduce((s, c) => s + c.size, 0);
  const sy = p.rows.reduce((s, r) => s + r.size, 0);
  const right = rowTotal ? Math.min(70, rowTotal.length * 7 + 18) : 0;
  const availW = VW - left - 12 - right;
  const k = Math.min(availW / sx, 200 / sy);
  // many columns (12 days) get narrower cells rather than leaving the picture
  const minCol = Math.max(14, Math.min(26, availW / p.cols.length));
  const W = Math.max(Math.min(availW, sx * k), p.cols.length * minCol);
  const Hh = Math.max(Math.min(200, sy * k), p.rows.length * 24);
  const ws = spans(p.cols.map((c) => c.size), W, minCol);
  const hs = spans(p.rows.map((r) => r.size), Hh, 24);
  const xs = ws.map((_w, i) => left + ws.slice(0, i).reduce((s, x) => s + x, 0));
  const ys = hs.map((_h, i) => top + hs.slice(0, i).reduce((s, x) => s + x, 0));
  const key = (r: number, c: number) => `${r},${c}`;
  const marked = new Set(p.marked.map(([r, c]) => key(r, c)));
  const cut = new Set(p.cut.map(([r, c]) => key(r, c)));
  const H = top + Hh + (p.caption !== undefined ? 30 : 10);
  return (
    <Svg h={H}>
      <g transform={`translate(${(VW - left - W - 12 - right) / 2} 0)`}>
        {p.rows.map((row, r) =>
          p.cols.map((col, c) => {
            const isCut = cut.has(key(r, c));
            const shadeR = p.markedRows.includes(r);
            const shadeC = p.markedCols.includes(c);
            const text = p.cells?.[r]?.[c];
            return (
              <g key={key(r, c)} className="fig-pop" style={{ animationDelay: `${(r * p.cols.length + c) * 25}ms` }}>
                <rect x={xs[c]} y={ys[r]} width={ws[c]} height={hs[r]} fill={isCut ? 'none' : 'var(--tone-soft)'} stroke={isCut ? 'var(--line-2)' : 'var(--tone)'} strokeWidth={1.4} strokeDasharray={isCut ? '4 3' : undefined} className={tc(undefined, 0)} />
                {!isCut && marked.has(key(r, c)) && <rect className={tc(undefined, 0)} x={xs[c] + 0.7} y={ys[r] + 0.7} width={ws[c] - 1.4} height={hs[r] - 1.4} fill="var(--tone)" fillOpacity={0.5} />}
                {!isCut && shadeR && <rect className={tc(undefined, 0)} x={xs[c] + 0.7} y={ys[r] + 0.7} width={ws[c] - 1.4} height={hs[r] - 1.4} fill="var(--tone)" fillOpacity={0.3} />}
                {!isCut && shadeC && <rect className={tc(undefined, 1)} x={xs[c] + 0.7} y={ys[r] + 0.7} width={ws[c] - 1.4} height={hs[r] - 1.4} fill="var(--tone)" fillOpacity={0.3} />}
                {text !== undefined && text !== '' && <text className="fig-num area-cell" x={xs[c] + ws[c] / 2} y={ys[r] + hs[r] / 2 + 5} textAnchor="middle">{svgText(text, locale)}</text>}
              </g>
            );
          }),
        )}
        {/* the outline on top, so the parts read as one rectangle */}
        <path
          className={tc(undefined, 0)}
          d={p.rows.flatMap((_r, r) => p.cols.map((_c, c) => (cut.has(key(r, c)) ? '' : `M${xs[c]} ${ys[r]} h${ws[c]} v${hs[r]} h${-ws[c]} Z`))).join(' ')}
          fill="none"
          stroke="var(--tone)"
          strokeWidth={1.4}
        />
        {p.cols.map((col, c) => col.label !== undefined && <text key={`c${c}`} className="fig-num area-dim" x={xs[c] + ws[c] / 2} y={top - 8} textAnchor="middle">{svgText(col.label, locale)}</text>)}
        {p.rows.map((row, r) => row.label !== undefined && <text key={`r${r}`} className="fig-num area-dim" x={left - 8} y={ys[r] + hs[r] / 2 + 4} textAnchor="end">{svgText(row.label, locale)}</text>)}
        {colTotal && (() => {
          // a bracket over all columns: the whole length the parts add up to (or that a part is cut from)
          const yb = top - (p.cols.some((c) => c.label !== undefined) ? 26 : 10);
          return (
            <g key="tc">
              <path d={`M${left} ${yb + 6} V${yb} H${left + W} V${yb + 6}`} fill="none" stroke="var(--ink-3)" strokeWidth={1.4} />
              <text className="fig-num area-dim" x={left + W / 2} y={yb - 5} textAnchor="middle">{svgText(p.total?.cols, locale)}</text>
            </g>
          );
        })()}
        {rowTotal && (
          <g key="tr">
            <path d={`M${left + W + 6} ${top} H${left + W + 12} V${top + Hh} H${left + W + 6}`} fill="none" stroke="var(--ink-3)" strokeWidth={1.4} />
            <text className="fig-num area-dim" x={left + W + 17} y={top + Hh / 2 + 4} textAnchor="start">{rowTotal}</text>
          </g>
        )}
      </g>
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 8} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ base-ten blocks
type BlockGroup = FigureOf<'blocks'>['groups'][number];

/** Where the flats, rods and cubes of a group go, for a unit cube of side u. */
function blockLayout(g: BlockGroup, u: number) {
  const flat = u * 10;
  const flatCols = Math.min(3, g.hundreds);
  const flatRows = Math.ceil(g.hundreds / 3);
  const onesCols = g.ones > 10 ? 4 : 2;
  const onesRows = Math.ceil(g.ones / onesCols);
  const wFlats = flatCols ? flatCols * (flat + 5) - 5 : 0;
  const rodRows = g.tens > 10 ? 2 : 1;
  const rodCols = Math.ceil(g.tens / rodRows);
  const wRods = rodCols ? rodCols * (u + 3) - 3 : 0;
  const wOnes = g.ones ? onesCols * (u + 2) - 2 : 0;
  const parts = [wFlats, wRods, wOnes].filter((w) => w > 0);
  const width = parts.reduce((s, w) => s + w, 0) + 10 * Math.max(0, parts.length - 1);
  const height = Math.max(flatRows * (flat + 5) - 5, rodRows * (flat + 5) - 5, onesRows * (u + 2), flat);
  return { flat, wFlats, rodCols, wRods, onesCols, width: Math.max(width, u * 4), height };
}

export function BlocksScene({ p, locale }: SceneProps<'blocks'>) {
  const SEP = p.sep ? 30 : 22;
  // the largest unit cube (up to 9 px) at which every group fits side by side
  const total = (u: number) => p.groups.reduce((s, g) => s + blockLayout(g, u).width, 0) + SEP * (p.groups.length - 1) + 16;
  const u = [9, 8, 7, 6, 5].find((x) => total(x) <= VW && p.groups.every((g) => blockLayout(g, x).height <= 200)) ?? 5;
  const lay = p.groups.map((g) => blockLayout(g, u));
  const labels = p.groups.some((g) => g.label !== undefined);
  const inner = Math.max(...lay.map((l) => l.height));
  const W = total(u);
  const w = Math.max(VW, W);
  const H = 8 + inner + (labels ? 26 : 8) + (p.caption !== undefined ? 22 : 0);
  let x = (w - W) / 2 + 8;
  return (
    <Svg w={w} h={H}>
      {p.groups.map((g, gi) => {
        const l = lay[gi];
        const F = l.flat;
        const x0 = x;
        x += l.width + SEP;
        const y0 = 8 + inner - l.height;
        const out: ReactNode[] = [];
        let cx = x0;
        for (let i = 0; i < g.hundreds; i++) {
          const fx = cx + (i % 3) * (F + 5);
          const fy = y0 + Math.floor(i / 3) * (F + 5);
          out.push(
            <g key={`h${i}`}>
              <rect x={fx} y={fy} width={F} height={F} rx={2} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.4} />
              <path d={Array.from({ length: 9 }, (_u, k) => `M${fx + (k + 1) * u} ${fy} v${F} M${fx} ${fy + (k + 1) * u} h${F}`).join(' ')} stroke="var(--tone)" strokeWidth={0.5} opacity={0.6} />
            </g>,
          );
        }
        if (l.wFlats) cx += l.wFlats + 10;
        for (let i = 0; i < g.tens; i++) {
          const rx = cx + (i % l.rodCols) * (u + 3);
          const ry = y0 + l.height - F - Math.floor(i / l.rodCols) * (F + 5);
          out.push(
            <g key={`t${i}`}>
              <rect x={rx} y={ry} width={u} height={F} rx={1.5} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.2} />
              <path d={Array.from({ length: 9 }, (_u, k) => `M${rx} ${ry + (k + 1) * u} h${u}`).join(' ')} stroke="var(--tone)" strokeWidth={0.5} opacity={0.6} />
            </g>,
          );
        }
        if (l.wRods) cx += l.wRods + 10;
        // ones fill from the bottom, in rows of two (or four), like counters on a table
        const onesBottom = y0 + l.height;
        for (let i = 0; i < g.ones; i++) {
          const ox = cx + (i % l.onesCols) * (u + 2);
          const oy = onesBottom - (Math.floor(i / l.onesCols) + 1) * (u + 2) + 2;
          out.push(<rect key={`o${i}`} x={ox} y={oy} width={u} height={u} rx={1.2} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.1} />);
        }
        return (
          <g key={gi} className={`${tc(g.tone, gi)} fig-pop`} style={{ animationDelay: `${gi * 120}ms` }}>
            {out}
            {g.label !== undefined && <text className="fig-num area-dim" x={x0 + l.width / 2} y={8 + inner + 20} textAnchor="middle">{svgText(g.label, locale)}</text>}
            {gi < p.groups.length - 1 && p.sep && <text className="fig-sep" x={x0 + l.width + SEP / 2} y={8 + inner / 2 + 7} textAnchor="middle">{p.sep}</text>}
          </g>
        );
      })}
      {p.caption !== undefined && <text className="fig-cap" x={w / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ angles
export function AnglesScene({ p, locale }: SceneProps<'angles'>) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  // ray length: as long as fits a 300 × 190 box around the vertex
  const len = (deg: number) => Math.min(Math.abs(Math.cos(rad(deg))) > 1e-6 ? 128 / Math.abs(Math.cos(rad(deg))) : Infinity, Math.abs(Math.sin(rad(deg))) > 1e-6 ? 84 / Math.abs(Math.sin(rad(deg))) : Infinity, 120);
  const tips = p.rays.map((d) => [len(d) * Math.cos(rad(d)), -len(d) * Math.sin(rad(d))] as [number, number]);
  const ys = [0, ...tips.map((t) => t[1])];
  const named = p.names !== undefined;
  const pad = named ? 22 : 12;
  const minY = Math.min(...ys) - pad;
  const maxY = Math.max(...ys) + pad + (p.vertex !== undefined ? 12 : 0);
  const cx = VW / 2;
  const cy = -minY;
  const H = maxY - minY + (p.caption !== undefined ? 22 : 0);
  // stacked arcs: an arc that overlaps an earlier one gets a larger radius
  const spansDeg = p.arcs.map((a) => {
    const from = p.rays[a.from] ?? 0;
    let sweep = ((p.rays[a.to] ?? 0) - from) % 360;
    if (sweep <= 0) sweep += 360;
    return { from, sweep };
  });
  const radius = spansDeg.map((sp, i) => {
    const over = spansDeg.slice(0, i).filter((q) => sp.from < q.from + q.sweep && q.from < sp.from + sp.sweep).length;
    return 30 + over * 14;
  });
  return (
    <Svg h={H}>
      {p.arcs.map((a, i) => {
        const { from, sweep } = spansDeg[i];
        const r = radius[i];
        const mid = rad(from + sweep / 2);
        const pt = (deg: number, rr: number) => [cx + rr * Math.cos(rad(deg)), cy - rr * Math.sin(rad(deg))] as const;
        const [x1, y1] = pt(from, r);
        const [x2, y2] = pt(from + sweep, r);
        const big = sweep > 180 ? 1 : 0;
        const lr = r + 13 + (sweep < 35 ? 10 : 0);
        return (
          <g key={`a${i}`} className={`${tc(a.tone, i)} fig-pop`} style={{ animationDelay: `${200 + i * 110}ms` }}>
            {a.right ? (
              <path d={`M${pt(from, 16).join(' ')} L${[cx + 16 * Math.SQRT2 * Math.cos(rad(from + 45)), cy - 16 * Math.SQRT2 * Math.sin(rad(from + 45))].join(' ')} L${pt(from + 90, 16).join(' ')}`} fill="var(--tone-soft)" stroke="var(--tone)" strokeWidth={1.6} />
            ) : (
              <path d={`M${cx} ${cy} L${fmt(x1)} ${fmt(y1)} A${r} ${r} 0 ${big} 0 ${fmt(x2)} ${fmt(y2)} Z`} fill="var(--tone-soft)" stroke="none" />
            )}
            {!a.right && <path d={`M${fmt(x1)} ${fmt(y1)} A${r} ${r} 0 ${big} 0 ${fmt(x2)} ${fmt(y2)}`} fill="none" stroke="var(--tone)" strokeWidth={2} />}
            {a.label !== undefined && <text className="fig-halo fig-tone" x={cx + (a.right ? 30 : lr) * Math.cos(mid)} y={cy - (a.right ? 30 : lr) * Math.sin(mid) + 4} textAnchor="middle">{svgText(a.label, locale)}</text>}
          </g>
        );
      })}
      {tips.map(([tx, ty], i) => (
        <g key={`r${i}`}>
          <path d={`M${cx} ${cy} L${cx + tx} ${cy + ty}`} stroke="var(--ink-2)" strokeWidth={2} strokeLinecap="round" />
          {named && p.names![i] != null && (
            <text className="fig-s" x={cx + tx * (1 + 14 / Math.hypot(tx, ty))} y={cy + ty * (1 + 14 / Math.hypot(tx, ty)) + 4} textAnchor="middle">{svgText(p.names![i] ?? undefined, locale)}</text>
          )}
        </g>
      ))}
      <circle cx={cx} cy={cy} r={3.5} fill="var(--ink-2)" />
      {p.vertex !== undefined && <text className="fig-s" x={cx} y={cy + 18} textAnchor="middle">{svgText(p.vertex, locale)}</text>}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ lever
export function LeverScene({ p, locale }: SceneProps<'lever'>) {
  const X0 = 30;
  const X1 = VW - 30;
  const px = (v: number) => X0 + (v / p.length) * (X1 - X0);
  const box = (size: number) => 22 + 10 * Math.sqrt(size);
  // an icon is drawn a little larger than a box of the same size
  const tall = (l: { size: number; icon?: string }) => (l.icon ? box(l.size) * 1.15 + 4 : box(l.size));
  const above = Math.max(0, ...p.loads.map((l) => tall(l) + (l.label !== undefined ? 18 : 0)), ...p.forces.filter((f) => f.dir === 'down').map((f) => 46 + (f.label !== undefined ? 14 : 0)));
  // a tilted beam lifts one end: make room above for what stands there
  const lift = p.tilt ? Math.max(0, ...[X0, X1].map((x) => -(x - px(p.pivot)) * Math.sin((p.tilt! * Math.PI) / 180))) : 0;
  const BY = 12 + above + lift;
  const FH = 28; // fulcrum height
  const armsY = BY + FH + 22;
  const H = armsY + p.arms.length * 22 + (p.caption !== undefined ? 22 : 0) + 4;
  const pv = px(p.pivot);
  return (
    <Svg h={H}>
      {/* ground and fulcrum stay level; the beam and what is on it tilt around the pivot */}
      <path d={`M${pv - 15} ${BY + FH + 4} L${pv} ${BY + 4} L${pv + 15} ${BY + FH + 4} Z`} fill="var(--surface-3)" stroke="var(--ink-2)" strokeWidth={1.6} strokeLinejoin="round" />
      <path d={`M${pv - 40} ${BY + FH + 4} H${pv + 40}`} stroke="var(--ink-3)" strokeWidth={2} strokeLinecap="round" />
      {p.pivotLabel !== undefined && <text className="fig-s" x={pv > VW - 110 ? pv - 20 : pv + 20} y={BY + FH - 3} textAnchor={pv > VW - 110 ? 'end' : 'start'}>{svgText(p.pivotLabel, locale)}</text>}
      <g transform={p.tilt ? `rotate(${p.tilt} ${pv} ${BY})` : undefined}>
        <rect x={X0} y={BY - 4} width={X1 - X0} height={8} rx={3} fill="var(--surface-2)" stroke="var(--ink-2)" strokeWidth={1.6} />
        {p.loads.map((l, i) => {
          const s = box(l.size);
          const x = px(l.at);
          return (
            <g key={`l${i}`} className={`${tc(l.tone, i)} fig-pop`} style={{ animationDelay: `${120 + i * 90}ms` }}>
              {l.icon ? (
                <text x={x} y={BY - 7} style={{ fontSize: s * 1.15 }} textAnchor="middle">{l.icon}</text>
              ) : (
                <rect x={x - s / 2} y={BY - 4 - s} width={s} height={s} rx={3} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.6} />
              )}
              {l.label !== undefined && <text className="fig-halo" x={Math.min(VW - 6, Math.max(6, x))} y={BY - 10 - tall(l)} textAnchor={x < 36 ? 'start' : x > VW - 36 ? 'end' : 'middle'}>{svgText(l.label, locale)}</text>}
            </g>
          );
        })}
        {p.forces.map((f, i) => {
          const x = px(f.at);
          const down = f.dir === 'down';
          const y1 = down ? BY - 50 : BY + 50;
          const y2 = down ? BY - 7 : BY + 7;
          return (
            <g key={`f${i}`} className={`${tc(f.tone, i + 2)} fig-pop`} style={{ animationDelay: `${200 + i * 90}ms` }}>
              <path d={`M${x} ${y1} V${y2}`} stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" />
              <path d={head(x, y2, down ? Math.PI / 2 : -Math.PI / 2, 9)} fill="none" stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              {f.label !== undefined && <text className="fig-halo fig-tone" x={x + 8} y={down ? y1 + 4 : y1 + 4} textAnchor="start">{svgText(f.label, locale)}</text>}
            </g>
          );
        })}
      </g>
      {p.arms.map((a, i) => {
        const x = px(a.at);
        const y = armsY + i * 22;
        const [l, r] = x < pv ? [x, pv] : [pv, x];
        return (
          <g key={`a${i}`} className="fig-pop" style={{ animationDelay: `${260 + i * 90}ms` }}>
            <path d={`M${l} ${y - 5} V${y + 5} M${r} ${y - 5} V${y + 5} M${l} ${y} H${r}`} stroke="var(--ink-3)" strokeWidth={1.4} />
            <path d={`M${pv} ${BY + FH + 6} V${y}`} stroke="var(--line-2)" strokeWidth={1} strokeDasharray="2 3" />
            <text className="fig-s fig-halo fig-num" x={(l + r) / 2} y={y - 4} textAnchor="middle">{svgText(a.label, locale)}</text>
          </g>
        );
      })}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ clock
/** Analog clocks side by side, an arrow with a time span between them. */
export function ClockScene({ p, locale }: SceneProps<'clock'>) {
  const n = p.clocks.length;
  const r = n === 1 ? 58 : n === 2 ? 52 : 40;
  const between = n > 1 ? (VW - 2 * n * r - 16) / (n - 1) : 0;
  const hasDigital = p.clocks.some((c) => c.digital);
  const hasLabel = p.clocks.some((c) => c.label !== undefined);
  const cy = 10 + r;
  let y = cy + r + 8;
  const digitalY = hasDigital ? (y += 16) : 0;
  const labelY = hasLabel ? (y += 17) : 0;
  const H = y + (p.caption !== undefined ? 24 : 6);
  const x0 = (VW - 2 * n * r - (n - 1) * between) / 2;
  const cxOf = (i: number) => x0 + r + i * (2 * r + between);
  return (
    <Svg h={H}>
      {p.clocks.map((c, i) => {
        const cx = cxOf(i);
        const hourA = (((c.h % 12) + c.m / 60) / 12) * Math.PI * 2;
        const minA = (c.m / 60) * Math.PI * 2;
        const at = (a: number, len: number) => [cx + Math.sin(a) * len, cy - Math.cos(a) * len] as const;
        const [hx, hy] = at(hourA, r * 0.5);
        const [mx, my] = at(minA, r * 0.78);
        return (
          <g key={i} className={`${tc(c.tone, i)} fig-pop`} style={{ animationDelay: `${i * 120}ms` }}>
            <circle cx={cx} cy={cy} r={r} fill="var(--surface)" stroke="var(--ink-2)" strokeWidth={2.2} />
            {Array.from({ length: 60 }, (_u, k) => {
              const a = (k / 60) * Math.PI * 2;
              const big = k % 5 === 0;
              const [x1, y1] = at(a, r - 3);
              const [x2, y2] = at(a, r - (big ? 9 : 5));
              return <path key={k} d={`M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`} stroke={big ? 'var(--ink-2)' : 'var(--line-2)'} strokeWidth={big ? 1.8 : 1} />;
            })}
            <path d={`M${cx} ${cy} L${hx.toFixed(1)} ${hy.toFixed(1)}`} stroke="var(--ink)" strokeWidth={4.5} strokeLinecap="round" />
            <path d={`M${cx} ${cy} L${mx.toFixed(1)} ${my.toFixed(1)}`} stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" />
            {/* the numbers lie over the hands: a hand pointing at the 12 must not cross it out */}
            {Array.from({ length: 12 }, (_u, k) => {
              const hour = k === 0 ? 12 : k;
              if (r < 50 && hour % 3 !== 0) return null;
              const [tx, ty] = at((k / 12) * Math.PI * 2, r - 19);
              return <text key={k} className="fig-s fig-num fig-halo" x={tx} y={ty + 4} textAnchor="middle">{hour}</text>;
            })}
            <circle cx={cx} cy={cy} r={4} fill="var(--ink)" />
            {c.digital && <text className="fig-num fig-strong" x={cx} y={digitalY} textAnchor="middle">{`${c.h}:${String(c.m).padStart(2, '0')}`}</text>}
            {c.label !== undefined && <text className="fig-s" x={cx} y={labelY} textAnchor="middle">{svgText(c.label, locale)}</text>}
          </g>
        );
      })}
      {n > 1 &&
        p.clocks.slice(1).map((_c, i) => {
          const x1 = cxOf(i) + r + 6;
          const x2 = cxOf(i + 1) - r - 6;
          return (
            <g key={`s${i}`} className="fig-pop" style={{ animationDelay: `${200 + i * 120}ms` }}>
              <path d={`M${x1} ${cy} H${x2}`} stroke="var(--ink-3)" strokeWidth={1.8} strokeLinecap="round" />
              <path d={head(x2, cy, 0, 7)} fill="none" stroke="var(--ink-3)" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
              {p.sep && <text className="fig-s fig-halo" x={(x1 + x2) / 2} y={cy - 8} textAnchor="middle">{p.sep}</text>}
            </g>
          );
        })}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}
