/**
 * Physics scenes of the figure widget: pendulum, circular motion, thin lens, a ray at a surface and
 * bodies with velocity arrows. Same rules as FigureSvg.tsx: one coordinate width (320), colours from
 * the tone classes, nothing the task does not say.
 */
import { figureText, lensImage, rayPath, type FigureLabel, type FigureOf, type FigureScene } from '@lumen/engine';
import { Svg, head, tc } from './FigureSvg.tsx';
import { svgText } from './svgText.tsx';

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };
const VW = 320;
const DEG = Math.PI / 180;
const textW = (s: string) => s.length * 6.3;

// ------------------------------------------------------------------ pendulum
/** A pendulum hanging from a ceiling: its swing as a dashed arc, the bob at one position, faint copies at the others. */
export function PendulumScene({ p, locale }: SceneProps<'pendulum'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const a = (p.angle * Math.PI) / 180;
  const cx = VW / 2;
  const py = 16;
  // words beside the turning points need room outside the swing
  const side = p.labels.left !== undefined || p.labels.right !== undefined;
  const len = Math.min(130, (VW / 2 - (side ? 100 : 40)) / Math.max(0.35, Math.sin(a)));
  const R = 12;
  const pos = {
    left: [cx - len * Math.sin(a), py + len * Math.cos(a)],
    middle: [cx, py + len],
    right: [cx + len * Math.sin(a), py + len * Math.cos(a)],
  } as const;
  const keys = ['left', 'middle', 'right'] as const;
  const hasLabels = p.labels.middle !== undefined;
  const bottom = py + len + R + (hasLabels ? 22 : 8);
  const H = bottom + (p.caption !== undefined ? 22 : 4);
  const [bx, by] = pos[p.at];
  // the height mark stands beside the right turning point – or, when a word stands under that point,
  // between the middle and the right position – or on the left when there is no room
  const hText = T(p.height);
  const room = VW - (pos.right[0] + R + 30) - hText.length * 6.3;
  const hx = side ? (pos.middle[0] + pos.right[0]) / 2 + 4 : room > 4 ? pos.right[0] + R + 18 : pos.left[0] - R - 18;
  const hRight = side || room > 4;
  const turnY = pos.right[1];
  const clampX = (x: number, text: string) => Math.max(4 + text.length * 3.2, Math.min(VW - 4 - text.length * 3.2, x));
  const bob = (x: number, y: number, faint: boolean) =>
    p.icon ? (
      <text x={x} y={y + 7} textAnchor="middle" style={{ fontSize: 22 }} opacity={faint ? 0.3 : 1}>{p.icon}</text>
    ) : (
      <circle cx={x} cy={y} r={R} fill={faint ? 'none' : 'var(--tone)'} stroke="var(--tone)" strokeWidth={faint ? 1.5 : 2} strokeDasharray={faint ? '3 3' : undefined} opacity={faint ? 0.6 : 1} />
    );
  return (
    <Svg h={H}>
      <g className="t-accent">
        <path d={`M${cx - 40} ${py} H${cx + 40}`} stroke="var(--ink-2)" strokeWidth={2.5} strokeLinecap="round" />
        {Array.from({ length: 9 }, (_u, i) => <path key={i} d={`M${cx - 36 + i * 9} ${py - 1} l-6 -8`} stroke="var(--line-2)" strokeWidth={1.4} />)}
        <path d={`M${pos.left[0]} ${pos.left[1]} A${len} ${len} 0 0 0 ${pos.right[0]} ${pos.right[1]}`} fill="none" stroke="var(--line-2)" strokeWidth={1.5} strokeDasharray="4 4" />
        {p.ghosts && keys.filter((k) => k !== p.at).map((k) => (
          <g key={k}>
            <path d={`M${cx} ${py} L${pos[k][0]} ${pos[k][1]}`} stroke="var(--ink-3)" strokeWidth={1.2} strokeDasharray="3 3" opacity={0.6} />
            {bob(pos[k][0], pos[k][1], true)}
          </g>
        ))}
        {p.height !== undefined && (
          <g>
            <path d={hx > pos.middle[0] ? `M${pos.middle[0] + R + 2} ${py + len} H${hx + 4}` : `M${hx - 4} ${py + len} H${pos.middle[0] - R - 2}`} stroke="var(--line-2)" strokeWidth={1} strokeDasharray="2 3" />
            <path d={hx > pos.right[0] ? `M${pos.right[0] + R + 2} ${turnY} H${hx + 4}` : hx < pos.left[0] ? `M${hx - 4} ${turnY} H${pos.left[0] - R - 2}` : `M${hx - 4} ${turnY} H${pos.right[0] - R - 2}`} stroke="var(--line-2)" strokeWidth={1} strokeDasharray="2 3" />
            <path d={`M${hx - 5} ${turnY} H${hx + 5} M${hx - 5} ${py + len} H${hx + 5} M${hx} ${turnY} V${py + len}`} stroke="var(--ink-2)" strokeWidth={1.4} />
            <text className="fig-s fig-halo" x={hx + (hRight ? 7 : -7)} y={(turnY + py + len) / 2 + 4} textAnchor={hRight ? 'start' : 'end'}>{hText}</text>
          </g>
        )}
        <g className="fig-pop">
          <path d={`M${cx} ${py} L${bx} ${by}`} stroke="var(--ink)" strokeWidth={1.8} />
          <circle cx={cx} cy={py} r={3.5} fill="var(--ink)" />
          {bob(bx, by, false)}
          {p.length !== undefined && (
            <text className="fig-s fig-halo" x={(cx + bx) / 2 + (p.at === 'left' ? -10 : 10)} y={(py + by) / 2} textAnchor={p.at === 'left' ? 'end' : 'start'}>{svgText(p.length, locale)}</text>
          )}
        </g>
        {p.labels.left !== undefined && <text className="fig-s fig-halo" x={pos.left[0] - R - 6} y={pos.left[1] + 4} textAnchor="end">{svgText(p.labels.left, locale)}</text>}
        {p.labels.right !== undefined && <text className="fig-s fig-halo" x={pos.right[0] + R + 6} y={pos.right[1] + 4} textAnchor="start">{svgText(p.labels.right, locale)}</text>}
        {p.labels.middle !== undefined && <text className="fig-s fig-halo" x={clampX(pos.middle[0], T(p.labels.middle))} y={pos.middle[1] + R + 15} textAnchor="middle">{svgText(p.labels.middle, locale)}</text>}
      </g>
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ orbit
/** A body on a circle around a centre; arrows for its velocity (along the path) and the force towards the centre. */
export function OrbitScene({ p, locale }: SceneProps<'orbit'>) {
  const R = 78;
  const cx = VW / 2;
  const cy = R + 34;
  const th = (p.angle * Math.PI) / 180;
  const bx = cx + R * Math.cos(th);
  const by = cy - R * Math.sin(th);
  // along the path: counter-clockwise is increasing angle
  const dir = p.clockwise ? -1 : 1;
  const tx = -Math.sin(th) * dir;
  const ty = -Math.cos(th) * dir;
  const ux = (cx - bx) / R;
  const uy = (cy - by) / R;
  const H = cy + R + 34 + (p.caption !== undefined ? 22 : 0);
  const vEnd = [bx + tx * 58, by + ty * 58] as const;
  const fEnd = [bx + ux * 50, by + uy * 50] as const;
  const anchorFor = (x: number) => (x < -0.3 ? 'end' : x > 0.3 ? 'start' : 'middle');
  // the radius as a dimension line a quarter turn away from the body
  const rth = th - (Math.PI / 2) * dir;
  const rx = cx + R * Math.cos(rth);
  const ry = cy - R * Math.sin(rth);
  const outX = Math.cos(th);
  const outY = -Math.sin(th);
  return (
    <Svg h={H}>
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--line-2)" strokeWidth={1.6} strokeDasharray="5 5" />
      {/* a small arrowhead on the path shows the direction of travel */}
      <path d={head(cx + R * Math.cos(th + Math.PI * dir * 0.9), cy - R * Math.sin(th + Math.PI * dir * 0.9), Math.atan2(-Math.cos(th + Math.PI * dir * 0.9) * dir, -Math.sin(th + Math.PI * dir * 0.9) * dir), 6)} fill="none" stroke="var(--ink-3)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      {p.radius !== undefined && (
        <g>
          <path d={`M${cx + (rx - cx) * 0.22} ${cy + (ry - cy) * 0.22} L${rx} ${ry}`} stroke="var(--ink-3)" strokeWidth={1.2} strokeDasharray="3 3" />
          <text className="fig-s fig-halo" x={cx + (rx - cx) * 0.6 - Math.sin(rth) * 10} y={cy + (ry - cy) * 0.6 - Math.cos(rth) * 10 + 4} textAnchor="middle">{svgText(p.radius, locale)}</text>
        </g>
      )}
      {p.center.icon ? <text x={cx} y={cy + 9} textAnchor="middle" style={{ fontSize: 26 }}>{p.center.icon}</text> : <circle cx={cx} cy={cy} r={6} fill="var(--ink-2)" />}
      {p.center.label !== undefined && <text className="fig-s fig-halo" x={cx} y={cy + (p.center.icon ? 30 : 20)} textAnchor="middle">{svgText(p.center.label, locale)}</text>}
      {p.velocity !== undefined && (
        <g className="t-a fig-pop">
          <path d={`M${bx} ${by} L${vEnd[0]} ${vEnd[1]}`} stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" />
          <path d={head(vEnd[0], vEnd[1], Math.atan2(ty, tx), 8)} fill="none" stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <text className="fig-s fig-halo fig-tone" x={vEnd[0] + tx * 8} y={vEnd[1] + ty * 8 + 4} textAnchor={anchorFor(tx)}>{svgText(p.velocity, locale)}</text>
        </g>
      )}
      {p.force !== undefined && (
        <g className="t-bad fig-pop" style={{ animationDelay: '120ms' }}>
          <path d={`M${bx} ${by} L${fEnd[0]} ${fEnd[1]}`} stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" />
          <path d={head(fEnd[0], fEnd[1], Math.atan2(uy, ux), 8)} fill="none" stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <text className="fig-s fig-halo fig-tone" x={(bx + fEnd[0]) / 2 + uy * 10 * dir} y={(by + fEnd[1]) / 2 - ux * 10 * dir + 4} textAnchor={anchorFor(uy * dir)}>{svgText(p.force, locale)}</text>
        </g>
      )}
      {p.body.icon ? <text x={bx} y={by + 8} textAnchor="middle" style={{ fontSize: 22 }}>{p.body.icon}</text> : <circle cx={bx} cy={by} r={9} className="t-accent" fill="var(--tone)" />}
      {p.body.label !== undefined && <text className="fig-s fig-halo" x={bx + outX * 22} y={by + outY * 22 + 4} textAnchor={anchorFor(outX)}>{svgText(p.body.label, locale)}</text>}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ lens
/** A thin lens on the optical axis: focal points, the object arrow, its image and the three principal rays. */
export function LensScene({ p, locale }: SceneProps<'lens'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const f = p.kind === 'converging' ? p.f : -p.f;
  const g = p.object;
  const { b, m } = lensImage(p);
  const far = !Number.isFinite(b) || Math.abs(b) > 6 * Math.max(g, p.f);
  const showImage = p.image && !far;
  // horizontal range in task units, with room on both sides
  const xs = [-g, -p.f, p.f, ...(showImage ? [b] : [])];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs, far ? p.f * 1.8 : 0);
  const pad = (hi - lo) * 0.08 + 0.001;
  const k = (VW - 16) / (hi - lo + 2 * pad);
  const X = (u: number) => 8 + (u - lo + pad) * k;
  // heights: the object is one unit; the image is m units (negative = upside down)
  const mm = showImage ? m : 0;
  const hpx = Math.min(44, 70 / Math.max(1, Math.abs(mm)));
  const up = Math.max(hpx, mm * hpx) + 18;
  const down = Math.max(0, -mm * hpx) + 18;
  const Y0 = 14 + up;
  const Y = (h: number) => Y0 - h * hpx;
  const dims = p.labels.g !== undefined || p.labels.b !== undefined;
  const H = Y0 + down + 14 + (dims ? 24 : 0) + (p.caption !== undefined ? 20 : 0);
  const lensH = Math.max(up, down) - 4;
  const L0 = X(0);
  const right = (VW - 6 - 8) / k + lo - pad;
  const left = lo - pad + 2 / k;
  // the three rays: a polyline before the lens, the line after it, and (virtual image) its dashed backward trace
  const y0Focal = (-f) / (g - f);
  const rays: { pre: [number, number][]; post: (x: number) => number; at: number }[] = [
    { pre: [[-g, 1], [0, 1]], post: (x) => 1 - x / f, at: 1 },
    { pre: [[-g, 1], [0, 0]], post: (x) => -x / g, at: 0 },
    ...(Number.isFinite(y0Focal) && Math.abs(y0Focal) < 4 ? [{ pre: [[-g, 1], [0, y0Focal]] as [number, number][], post: () => y0Focal, at: y0Focal }] : []),
  ];
  const clipY = (x: number, y: number, x0: number, y0: number): [number, number] => {
    // keep a ray inside the picture: cut it where it leaves the top or the bottom
    const top = (Y0 - 6) / hpx;
    const bot = -(H - Y0 - 4) / hpx;
    if (y <= top && y >= bot) return [x, y];
    const yl = y > top ? top : bot;
    return [x0 + ((yl - y0) / (y - y0)) * (x - x0), yl];
  };
  const lensPath =
    p.kind === 'converging'
      ? `M${L0} ${Y0 - lensH} Q${L0 + 11} ${Y0} ${L0} ${Y0 + lensH} Q${L0 - 11} ${Y0} ${L0} ${Y0 - lensH} Z`
      : `M${L0 - 7} ${Y0 - lensH} H${L0 + 7} Q${L0 + 1} ${Y0} ${L0 + 7} ${Y0 + lensH} H${L0 - 7} Q${L0 - 1} ${Y0} ${L0 - 7} ${Y0 - lensH} Z`;
  const arrow = (x: number, h: number, cls: string, dashed: boolean, key: string) => (
    <g key={key} className={cls}>
      <path d={`M${X(x)} ${Y0} V${Y(h)}`} stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" strokeDasharray={dashed ? '4 4' : undefined} />
      <path d={head(X(x), Y(h), h > 0 ? -Math.PI / 2 : Math.PI / 2, 7)} fill="none" stroke="var(--tone)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
  const dimY = Y0 + down + 14;
  const dim = (a: number, z: number, text: string, key: string) => (
    <g key={key}>
      <path d={`M${X(a)} ${dimY - 5} V${dimY + 5} M${X(z)} ${dimY - 5} V${dimY + 5} M${X(a)} ${dimY} H${X(z)}`} stroke="var(--ink-3)" strokeWidth={1.2} />
      <text className="fig-s fig-halo" x={(X(a) + X(z)) / 2} y={dimY + 4} textAnchor="middle">{text}</text>
    </g>
  );
  const fLabel = p.labels.f !== undefined ? T(p.labels.f) : 'F';
  return (
    <Svg h={H}>
      <path d={`M4 ${Y0} H${VW - 4}`} stroke="var(--line-2)" strokeWidth={1.2} />
      <g className="t-e">
        <path d={lensPath} fill="var(--tone)" opacity={0.16} />
        <path d={lensPath} fill="none" stroke="var(--tone)" strokeWidth={1.6} />
      </g>
      {[-p.f, p.f].map((u, i) => (
        <g key={`f${i}`}>
          <circle cx={X(u)} cy={Y0} r={3} fill="var(--ink)" />
          <text className="fig-s fig-halo" x={X(u)} y={Y0 + 15} textAnchor="middle">{i === 1 && p.labels.f === undefined ? "F'" : fLabel}</text>
        </g>
      ))}
      {p.rays && rays.map((r, i) => {
        const [ex, ey] = clipY(right, r.post(right), 0, r.at);
        const pre = r.pre.map(([x, y]) => `${X(x)} ${Y(y)}`).join(' L');
        return (
          <g key={`r${i}`} className={tc(undefined, i + 1)}>
            <path d={`M${pre} L${X(ex)} ${Y(ey)}`} fill="none" stroke="var(--tone)" strokeWidth={1.6} strokeLinejoin="round" opacity={0.9} />
            {showImage && b < 0 && <path d={`M${X(0)} ${Y(r.at)} L${X(Math.max(b, left))} ${Y(r.post(Math.max(b, left)))}`} stroke="var(--tone)" strokeWidth={1.2} strokeDasharray="3 4" opacity={0.75} />}
          </g>
        );
      })}
      {arrow(-g, 1, 't-accent', false, 'obj')}
      {p.labels.object !== undefined && <text className="fig-s fig-halo" x={X(-g)} y={Y(1) - 10} textAnchor="middle">{svgText(p.labels.object, locale)}</text>}
      {showImage && arrow(b, mm, 't-warn', b < 0, 'img')}
      {showImage && p.labels.image !== undefined && <text className="fig-s fig-halo" x={X(b)} y={mm > 0 ? Y(mm) - 10 : Y(mm) + 18} textAnchor="middle">{svgText(p.labels.image, locale)}</text>}
      {p.labels.g !== undefined && dim(-g, 0, T(p.labels.g), 'g')}
      {p.labels.b !== undefined && showImage && dim(0, b, T(p.labels.b), 'b')}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ ray
/** A ray meeting a surface: the normal, the incoming ray, the reflected one and (refraction) the ray in the second medium. */
export function RayScene({ p, locale }: SceneProps<'ray'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const cx = VW / 2;
  const cy = 112;
  const R = 104;
  const H = cy + (p.kind === 'reflect' ? 30 : 104) + (p.caption !== undefined ? 22 : 0);
  const a = p.angle * DEG;
  const { out, total } = p.kind === 'refract' ? rayPath(p) : { out: 0, total: false };
  const o = out * DEG;
  const inStart = [cx - R * Math.sin(a), cy - R * Math.cos(a)] as const;
  const refl = [cx + R * Math.sin(a), cy - R * Math.cos(a)] as const;
  const refr = [cx + R * Math.sin(o), cy + R * Math.cos(o)] as const;
  const showRefl = p.kind === 'reflect' || p.reflected || total;
  const showRefr = p.kind === 'refract' && !total;
  const arc = (r: number, from: number, to: number, down: boolean) => {
    // angles measured from the normal; from/to in radians, positive = to the right
    const sy = down ? 1 : -1;
    const x1 = cx + r * Math.sin(from);
    const y1 = cy + sy * r * Math.cos(from);
    const x2 = cx + r * Math.sin(to);
    const y2 = cy + sy * r * Math.cos(to);
    const sweep = (to > from) === down ? 0 : 1;
    return `M${x1} ${y1} A${r} ${r} 0 0 ${sweep} ${x2} ${y2}`;
  };
  const rayLine = (from: readonly [number, number], to: readonly [number, number], cls: string, faint: boolean, key: string) => {
    const [mx, my] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
    return (
      <g key={key} className={cls} opacity={faint ? 0.55 : 1}>
        <path d={`M${from[0]} ${from[1]} L${to[0]} ${to[1]}`} stroke="var(--tone)" strokeWidth={faint ? 1.8 : 2.6} strokeLinecap="round" />
        <path d={head(mx + Math.cos(ang) * 5, my + Math.sin(ang) * 5, ang, 7)} fill="none" stroke="var(--tone)" strokeWidth={faint ? 1.8 : 2.6} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );
  };
  const angLabel = (t: number, down: boolean, text: string, key: string) => {
    const r = 52;
    const half = t / 2;
    const x = cx + r * Math.sin(half);
    const y = cy + (down ? 1 : -1) * r * Math.cos(half) + 4;
    return <text key={key} className="fig-s fig-halo" x={x} y={y} textAnchor="middle">{text}</text>;
  };
  return (
    <Svg h={H}>
      {p.kind === 'refract' ? (
        // the optically denser medium is tinted (the lower one when no indices are given)
        p.n && p.n[0] > p.n[1] ? (
          <rect x={4} y={4} width={VW - 8} height={cy - 4} rx={4} className="t-e" fill="var(--tone)" opacity={0.14} />
        ) : (
          <rect x={4} y={cy} width={VW - 8} height={H - cy - (p.caption !== undefined ? 24 : 4)} rx={4} className="t-e" fill="var(--tone)" opacity={0.14} />
        )
      ) : (
        <g>
          {Array.from({ length: 30 }, (_u, i) => <path key={i} d={`M${14 + i * 10} ${cy + 2} l-8 9`} stroke="var(--line-2)" strokeWidth={1.3} />)}
        </g>
      )}
      <path d={`M4 ${cy} H${VW - 4}`} stroke="var(--ink-2)" strokeWidth={p.kind === 'reflect' ? 3 : 1.6} />
      <path d={`M${cx} ${cy - R - 2} V${cy + (p.kind === 'refract' ? R : 0)}`} stroke="var(--ink-3)" strokeWidth={1.2} strokeDasharray="4 4" />
      {p.media && (
        <g>
          <text className="fig-s" x={10} y={cy - 10}>{svgText(p.media[0], locale)}</text>
          <text className="fig-s" x={10} y={cy + 20}>{svgText(p.media[1], locale)}</text>
        </g>
      )}
      {/* angle arcs, measured from the normal */}
      {p.angle > 0 && <path d={arc(40, -a, 0, false)} fill="none" stroke="var(--ink-2)" strokeWidth={1.3} />}
      {p.labels.in !== undefined && p.angle > 0 && angLabel(-a, false, T(p.labels.in), 'li')}
      {showRefl && p.angle > 0 && p.labels.reflected !== undefined && <path d={arc(40, 0, a, false)} fill="none" stroke="var(--ink-2)" strokeWidth={1.3} />}
      {showRefl && p.labels.reflected !== undefined && angLabel(a, false, T(p.labels.reflected), 'lr')}
      {showRefr && out > 0 && <path d={arc(40, 0, o, true)} fill="none" stroke="var(--ink-2)" strokeWidth={1.3} />}
      {showRefr && p.labels.out !== undefined && angLabel(o, true, T(p.labels.out), 'lo')}
      {rayLine(inStart, [cx, cy], 't-warn', false, 'in')}
      {showRefl && rayLine([cx, cy], refl, 't-warn', p.kind === 'refract' && !total, 'refl')}
      {showRefr && rayLine([cx, cy], refr, 't-warn', false, 'refr')}
      <circle cx={cx} cy={cy} r={2.5} fill="var(--ink)" />
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}

// ------------------------------------------------------------------ motion
/** Rows of bodies on a track (before / after), each with a velocity arrow whose length follows its speed. */
export function MotionScene({ p, locale }: SceneProps<'motion'>) {
  const T = (v: FigureLabel | undefined) => figureText(v, locale);
  const rowLabelW = p.rows.some((r) => r.label !== undefined) ? Math.min(78, Math.max(...p.rows.map((r) => textW(T(r.label)))) + 10) : 0;
  const x0 = 6 + rowLabelW;
  const x1 = VW - 6;
  const vmax = Math.max(1e-9, ...p.rows.flatMap((r) => r.bodies.map((b) => Math.abs(b.v))));
  const rowH = 82;
  const H = p.rows.length * rowH + 4 + (p.caption !== undefined ? 22 : 0);
  return (
    <Svg h={H}>
      {p.rows.map((r, ri) => {
        const top = ri * rowH;
        const ground = top + rowH - 12;
        const bh = 32;
        const by = ground - bh - 1;
        const widths = r.bodies.map((b) => Math.max(46, (b.label !== undefined ? textW(T(b.label)) : 0) + (b.icon ? 26 : 0) + 16));
        const gap = r.joined ? 0 : r.spring ? 34 : 0;
        const wallW = r.wall ? 10 : 0;
        const left = x0 + (r.wall === 'left' ? wallW + 4 : 0);
        const rightEdge = x1 - (r.wall === 'right' ? wallW + 4 : 0);
        const span = rightEdge - left;
        // bodies: touching or with a spring – as one block in the middle; otherwise spread over the track
        const xs: number[] = [];
        if (r.joined || r.spring) {
          const total = widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, r.bodies.length - 1);
          let x = left + (span - total) / 2;
          widths.forEach((w) => { xs.push(x); x += w + gap; });
        } else {
          const slot = span / r.bodies.length;
          widths.forEach((w, i) => xs.push(left + slot * i + (slot - w) / 2));
        }
        // bodies stuck together with one velocity share one arrow over the whole block
        const shared = r.joined && r.bodies.length > 1 && r.bodies.every((b) => b.v === r.bodies[0].v);
        const blockMid = (xs[0] + xs[xs.length - 1] + widths[widths.length - 1]) / 2;
        const sharedLabel = shared ? r.bodies.find((b) => b.vLabel !== undefined)?.vLabel : undefined;
        return (
          <g key={ri}>
            {r.label !== undefined && <text className="fig-s" x={6} y={by + bh / 2 + 4} fontWeight={600}>{svgText(r.label, locale)}</text>}
            <path d={`M${x0} ${ground} H${x1}`} stroke="var(--ink-3)" strokeWidth={1.5} />
            {Array.from({ length: Math.floor((x1 - x0) / 12) }, (_u, i) => <path key={i} d={`M${x0 + 6 + i * 12} ${ground + 1} l-5 6`} stroke="var(--line-2)" strokeWidth={1.1} />)}
            {r.wall && (
              <g>
                <rect x={r.wall === 'left' ? x0 : x1 - wallW} y={ground - 58} width={wallW} height={58} fill="var(--line-2)" />
              </g>
            )}
            {r.spring && r.bodies.length > 1 && (() => {
              const sx = xs[0] + widths[0];
              const ex = xs[1];
              const n = 7;
              const step = (ex - sx) / n;
              const yy = by + bh / 2;
              const d = Array.from({ length: n }, (_u, i) => `L${sx + step * (i + 0.5)} ${yy + (i % 2 ? 6 : -6)}`).join(' ');
              return <path d={`M${sx} ${yy} ${d} L${ex} ${yy}`} fill="none" stroke="var(--ink-2)" strokeWidth={1.6} strokeLinejoin="round" />;
            })()}
            {r.bodies.map((b, bi) => {
              const x = xs[bi];
              const w = widths[bi];
              const cxb = shared ? blockMid : x + w / 2;
              const first = !shared || bi === 0;
              const vLabel = shared ? (bi === 0 ? sharedLabel : undefined) : b.vLabel;
              const len = b.v === 0 || !first ? 0 : 14 + (Math.abs(b.v) / vmax) * 50;
              const dir = Math.sign(b.v);
              const ay = by - 13;
              const ax0 = cxb - (dir * len) / 2;
              const ax1 = cxb + (dir * len) / 2;
              const label = b.label !== undefined ? T(b.label) : '';
              return (
                <g key={bi} className={tc(b.tone, bi + 1)}>
                  <rect x={x} y={by} width={w} height={bh} rx={6} fill="var(--tone-mid)" stroke="var(--tone)" strokeWidth={1.6} />
                  {b.icon && <text x={label ? x + 16 : x + w / 2} y={by + bh / 2 + 7} textAnchor="middle" style={{ fontSize: 18 }}>{b.icon}</text>}
                  {label && <text className="fig-s" x={b.icon ? x + 30 + (w - 30) / 2 - 4 : x + w / 2} y={by + bh / 2 + 4.5} textAnchor="middle" fontWeight={600}>{label}</text>}
                  {len > 0 && (
                    <g className="fig-pop">
                      <path d={`M${ax0} ${ay} L${ax1} ${ay}`} stroke="var(--tone)" strokeWidth={2.6} strokeLinecap="round" />
                      <path d={head(ax1, ay, dir > 0 ? 0 : Math.PI, 7)} fill="none" stroke="var(--tone)" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                    </g>
                  )}
                  {vLabel !== undefined && <text className="fig-s fig-halo fig-tone" x={Math.max(4 + textW(T(vLabel)) / 2, Math.min(VW - 4 - textW(T(vLabel)) / 2, cxb))} y={ay - 8} textAnchor="middle">{svgText(vLabel, locale)}</text>}
                </g>
              );
            })}
          </g>
        );
      })}
      {p.caption !== undefined && <text className="fig-cap" x={VW / 2} y={H - 6} textAnchor="middle">{svgText(p.caption, locale)}</text>}
    </Svg>
  );
}
