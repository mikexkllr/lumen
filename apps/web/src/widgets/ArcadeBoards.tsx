/** Games on a board: vector race, outbreak, laser lab, star flight, hunts, jugs, river, molecules. */
import { useEffect, useId, useRef, useState } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import {
  bondLinks,
  bondsAt,
  bondsWanted,
  bondsWidget,
  curveFn,
  curveHits,
  curveWidget,
  formatNumber,
  huntHeight,
  huntMinimum,
  huntWidget,
  jugsWidget,
  laserMirrors,
  laserTargets,
  laserTrace,
  laserWidget,
  outbreakSaved,
  outbreakWidget,
  outbreakWords,
  racerLine,
  racerStars,
  racerVelocity,
  racerWidget,
  riverWidget,
  type BondsParams,
  type BondsState,
  type CurveParams,
  type CurveState,
  type HuntParams,
  type HuntState,
  type JugsParams,
  type JugsState,
  type LaserParams,
  type LaserState,
  type OutbreakParams,
  type OutbreakState,
  type RacerParams,
  type RacerState,
  type RiverParams,
  type RiverState,
} from '@lumen/engine';
import { ExprText } from '../components/ExprText.tsx';
import { GameLine, MiniButton, press, svgPoint, Tries } from './arcade.tsx';
import { Plane, printed } from './Plane.tsx';
import { tr, type WidgetViewProps } from './types.ts';

const STAR = 'M0,-1 L0.29,-0.36 L0.98,-0.28 L0.47,0.19 L0.61,0.86 L0,0.52 L-0.61,0.86 L-0.47,0.19 L-0.98,-0.28 L-0.29,-0.36 Z';

// ---------------- Vector race ----------------

export function RacerView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<RacerParams, RacerState>) {
  const C = 30;
  const cols = params.map[0].length;
  const rows = params.map.length;
  const [px, py] = state.path[state.path.length - 1];
  const c = (v: number) => v * C + C / 2;
  const [vx, vy] = state.vel;
  const speed = Math.max(Math.abs(vx), Math.abs(vy));
  const moves = state.path.length - 1;
  const all = racerStars(params);
  const live = !readOnly && !state.end;
  const options = live
    ? [-1, 0, 1].flatMap((ay) => [-1, 0, 1].map((ax) => {
        const [nx, ny] = racerVelocity(params, state, ax, ay);
        const to: [number, number] = [px + nx, py + ny];
        const crash = racerLine([px, py], to).some(([x, y]) => (params.map[y]?.[x] ?? '#') === '#');
        return { ax, ay, to, crash, inside: to[0] >= 0 && to[1] >= 0 && to[0] < cols && to[1] < rows };
      }))
    : [];
  const lander = params.gravity > 0;
  // too fast to turn or to stop: whatever the thrust, the next move leaves the map
  const lost = live && options.every((o) => !o.inside);
  useEffect(() => {
    if (!lost) return;
    const id = setTimeout(() => dispatch({ type: 'push', ax: 0, ay: 0 }), 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);
  return (
    <div className="g-racer" role="group" aria-label={racerWidget.describe(state, params, locale)}>
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${cols * C} ${rows * C}`} className={`board ${lander ? 'night' : ''}`}>
          {params.map.flatMap((row, y) => [...row].map((ch, x) => {
            if (ch === '#') return <rect key={`${x},${y}`} x={x * C} y={y * C} width={C + 0.5} height={C + 0.5} className="wall" />;
            if (ch === 'F') return <g key={`${x},${y}`} className="finish"><rect x={x * C} y={y * C} width={C} height={C} />{[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => ((i + j) % 2 ? null : <rect key={`${i}${j}`} className="check" x={x * C + (i * C) / 3} y={y * C + (j * C) / 3} width={C / 3} height={C / 3} />)))}</g>;
            return <circle key={`${x},${y}`} cx={c(x)} cy={c(y)} r="1.4" className="dot" />;
          }))}
          {params.map.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === '*' ? [<path key={`s${x},${y}`} d={STAR} transform={`translate(${c(x)} ${c(y)}) scale(10)`} className={`star ${state.stars.includes(`${x},${y}`) ? 'got' : ''}`} />] : [])))}
          <polyline points={state.path.map(([x, y]) => `${c(x)},${c(y)}`).join(' ')} className="trail" />
          {state.path.slice(0, -1).map(([x, y], i) => <circle key={i} cx={c(x)} cy={c(y)} r="3.2" className="past" />)}
          {live && speed > 0 && <line x1={c(px)} y1={c(py)} x2={c(px + vx)} y2={c(py + vy + params.gravity)} className="coast" />}
          {options.filter((o) => o.inside).map((o) => (
            <g key={`${o.ax}${o.ay}`} className={`aim ${o.crash ? 'crash' : ''} ${o.ax === 0 && o.ay === 0 ? 'mid' : ''}`} role="button" tabIndex={0} onClick={() => dispatch({ type: 'push', ax: o.ax, ay: o.ay })} onKeyDown={press(() => dispatch({ type: 'push', ax: o.ax, ay: o.ay }))} aria-label={tr(locale, `nach Spalte ${o.to[0] + 1}, Zeile ${o.to[1] + 1}${o.crash ? ' (Zusammenstoß)' : ''}`, `to column ${o.to[0] + 1}, row ${o.to[1] + 1}${o.crash ? ' (crash)' : ''}`)}>
              <rect x={o.to[0] * C} y={o.to[1] * C} width={C} height={C} fill="transparent" />
              <circle cx={c(o.to[0])} cy={c(o.to[1])} r="8" />
            </g>
          ))}
          <motion.g pointerEvents="none" animate={{ x: c(px), y: c(py) }} initial={false} transition={{ type: 'spring', stiffness: 220, damping: 24 }}>
            {/* the emoji points up and to the right: turn it into the direction of flight */}
            <text textAnchor="middle" dominantBaseline="central" fontSize="21" aria-hidden="true" transform={state.end === 'crash' ? undefined : `rotate(${lander ? -45 : speed > 0 ? (Math.atan2(vy, vx) * 180) / Math.PI + 45 : 45})`}>{state.end === 'crash' ? '💥' : '🚀'}</text>
          </motion.g>
        </svg>
      </div>
      <GameLine tone={state.end ? (state.end === 'won' ? 'won' : 'lost') : undefined} icon={state.end ? (state.end === 'won' ? 'trophy' : 'alert') : 'zap'} action={!readOnly && moves > 0 ? <MiniButton icon="undo" label={tr(locale, 'Zug zurück', 'Take back')} onClick={() => dispatch({ type: 'undo' })} /> : undefined}>
        {state.end === 'won' ? tr(locale, 'Ziel erreicht!', 'You made it!') : state.end === 'crash' ? tr(locale, 'Zusammenstoß!', 'Crash!') : state.end === 'late' ? tr(locale, 'Keine Züge mehr.', 'Out of moves.') : <>
          {tr(locale, 'Tempo', 'Speed')} <b className="tnum">{speed}</b> · {tr(locale, 'Zug', 'move')} <b className="tnum">{moves}/{params.maxMoves}</b>
          {all > 0 && <> · ⭐ <b className="tnum">{state.stars.length}/{all}</b></>}
          {params.landing !== undefined && <> · {tr(locale, `Landen mit höchstens ${params.landing}`, `land at ${params.landing} or less`)}</>}
        </>}
      </GameLine>
    </div>
  );
}

// ---------------- Outbreak ----------------

export function OutbreakView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<OutbreakParams, OutbreakState>) {
  const pos = new Map(params.nodes.map((n) => [n.id, n]));
  const saved = outbreakSaved(state, params);
  const [name, hit, safe] = outbreakWords(params, locale);
  const won = state.over && saved >= params.save;
  const ys = params.nodes.map((n) => n.y);
  const top = Math.min(...ys) - 9;
  const height = Math.max(...ys) + 9 - top;
  return (
    <div className={`g-outbreak ${params.theme}`} role="group" aria-label={outbreakWidget.describe(state, params, locale)}>
      <div className="svg-wrap">
        <svg viewBox={`0 ${top} 100 ${height}`} className="board">
          {params.edges.map(([a, b], i) => {
            const A = pos.get(a)!;
            const B = pos.get(b)!;
            const cut = state.safe.includes(a) || state.safe.includes(b);
            const hot = state.hit.includes(a) && state.hit.includes(b);
            return <line key={i} x1={A.x} y1={A.y} x2={B.x} y2={B.y} className={`edge ${cut ? 'cut' : hot ? 'hot' : ''}`} />;
          })}
          {params.nodes.map((n) => {
            const sick = state.hit.includes(n.id);
            const shield = state.safe.includes(n.id);
            const can = !readOnly && !state.over && !sick && !shield;
            const go = () => can && dispatch({ type: 'protect', id: n.id });
            return (
              <g key={n.id} transform={`translate(${n.x} ${n.y})`} className={`place ${sick ? 'sick' : shield ? 'safe' : ''} ${state.fresh.includes(n.id) ? 'fresh' : ''} ${can ? 'can' : ''}`} role={can ? 'button' : 'img'} tabIndex={can ? 0 : undefined} onClick={go} onKeyDown={press(go)} aria-label={`${n.id}: ${sick ? hit : shield ? safe : tr(locale, 'gesund', 'healthy')}`}>
                <circle r="8" fill="transparent" />
                <circle r="5" className="body" />
                {shield ? <path d="M0,-2.8 L2.4,-1.9 V0.4 C2.4,2 1,2.8 0,3.3 C-1,2.8 -2.4,2 -2.4,0.4 V-1.9 Z" className="mark" /> : sick ? <path d="M-1.7,-1.7 L1.7,1.7 M1.7,-1.7 L-1.7,1.7" className="cross" /> : null}
              </g>
            );
          })}
        </svg>
      </div>
      <GameLine tone={state.over ? (won ? 'won' : 'lost') : undefined} icon={state.over ? (won ? 'trophy' : 'alert') : 'target'} action={!readOnly && state.safe.length > 0 ? <MiniButton icon="reset" label={tr(locale, 'Neu starten', 'Restart')} onClick={() => dispatch({ type: 'reset' })} /> : undefined}>
        {state.over ? tr(locale, `${saved} von ${params.nodes.length} verschont.`, `${saved} of ${params.nodes.length} spared.`) : <>{tr(locale, `Schütze ${state.left}, dann springt ${params.theme === 'virus' ? 'das' : params.theme === 'blackout' ? 'der' : 'das'} ${name} weiter.`, `Protect ${state.left}, then the ${name} jumps on.`)} <b className="tnum">{tr(locale, `Ziel: ${params.save} verschont`, `Goal: ${params.save} spared`)}</b></>}
      </GameLine>
    </div>
  );
}

// ---------------- Laser lab ----------------

export function LaserView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<LaserParams, LaserState>) {
  const C = 40;
  const cols = params.map[0].length;
  const rows = params.map.length;
  const { beams, lit } = laserTrace(params, state.set);
  const total = laserTargets(params).length;
  const left = laserMirrors(params) - Object.keys(state.set).length;
  const won = lit.size === total;
  const mirror = (m: string) => (m === '/' ? 'M-13,13 L13,-13' : 'M-13,-13 L13,13');
  return (
    <div className="g-laser" role="group" aria-label={laserWidget.describe(state, params, locale)}>
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${cols * C} ${rows * C}`} className="board night">
          {params.map.flatMap((row, y) => [...row].map((ch, x) => {
            const id = `${x},${y}`;
            const at = `translate(${x * C + C / 2} ${y * C + C / 2})`;
            if (ch === '#') return <rect key={id} x={x * C} y={y * C} width={C + 0.5} height={C + 0.5} className="wall" />;
            if ('><^v'.includes(ch)) return <g key={id} transform={`${at} rotate(${{ '>': 0, v: 90, '<': 180, '^': 270 }[ch]})`} className="gun"><rect x="-15" y="-9" width="24" height="18" rx="5" /><rect x="7" y="-4" width="9" height="8" rx="2" /></g>;
            if (ch === 'T') return <g key={id} transform={at} className={`target ${lit.has(id) ? 'lit' : ''}`}><circle r="13" /><circle r="6" /></g>;
            if (ch === '/' || ch === '\\') return <path key={id} d={mirror(ch)} transform={at} className="mirror fixed" />;
            if (ch === '+') return <g key={id} transform={at} className="splitter"><rect x="-11" y="-11" width="22" height="22" rx="3" /><path d="M-11,11 L11,-11" /></g>;
            if (ch !== '?') return <circle key={id} cx={x * C + C / 2} cy={y * C + C / 2} r="1.2" className="dot" />;
            const m = state.set[id];
            const can = !readOnly && (!!m || left > 0);
            const go = () => can && dispatch({ type: 'turn', at: id });
            return (
              <g key={id} transform={at} className={`holder ${m ? 'on' : ''} ${can ? 'can' : ''}`} role="button" tabIndex={can ? 0 : undefined} onClick={go} onKeyDown={press(go)} aria-label={tr(locale, `Halterung Spalte ${x + 1}, Zeile ${y + 1}: ${m ?? 'leer'}`, `holder column ${x + 1}, row ${y + 1}: ${m ?? 'empty'}`)}>
                <rect x="-20" y="-20" width="40" height="40" fill="transparent" />
                <rect x="-15" y="-15" width="30" height="30" rx="7" className="slot" />
                {m ? <motion.path key={m} d={mirror(m)} className="mirror" initial={{ rotate: -50, opacity: 0.4 }} animate={{ rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 20 }} /> : <path d="M-4,0 H4 M0,-4 V4" className="plus" />}
              </g>
            );
          }))}
          <g className="beams" aria-hidden="true">
            {beams.map((b, i) => {
              const pts = b.points.map(([x, y]) => `${x * C + C / 2},${y * C + C / 2}`).join(' ');
              return <g key={`${i}-${pts}`}><polyline points={pts} className="glow" /><polyline points={pts} className="ray" /></g>;
            })}
          </g>
        </svg>
      </div>
      <GameLine tone={won ? 'won' : undefined} icon={won ? 'trophy' : 'target'} action={!readOnly && left < laserMirrors(params) ? <MiniButton icon="reset" label={tr(locale, 'Alle Spiegel weg', 'Remove all mirrors')} onClick={() => dispatch({ type: 'reset' })} /> : undefined}>
        {tr(locale, 'Ziele', 'Targets')} <b className="tnum">{lit.size}/{total}</b> · {tr(locale, 'Spiegel übrig', 'mirrors left')} <b className="tnum">{left}</b>
        {!readOnly && !won && Object.keys(state.set).length === 0 && <> · {tr(locale, 'Tippe ein Plus an.', 'Tap a plus.')}</>}
      </GameLine>
    </div>
  );
}

// ---------------- Star flight ----------------

export function CurveView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<CurveParams, CurveState>) {
  const f = curveFn(params, state.values);
  const hits = curveHits(params, state.values);
  const n = hits.stars.filter(Boolean).length;
  const won = n === params.stars.length && !hits.rocks.some(Boolean);
  return (
    <div className="g-curve" role="group" aria-label={curveWidget.describe(state, params, locale)}>
      <Plane x={params.x} y={params.y} label={curveWidget.describe(state, params, locale)} locale={locale}>
        {(m) => {
          let d = '';
          let pen = false;
          for (let i = 0; i <= 320; i++) {
            const x = params.x[0] + ((params.x[1] - params.x[0]) * i) / 320;
            const y = f(x);
            const span = params.y[1] - params.y[0];
            if (!Number.isFinite(y) || y > params.y[1] + span || y < params.y[0] - span) { pen = false; continue; }
            d += `${pen ? 'L' : 'M'}${m.sx(x).toFixed(1)},${m.sy(y).toFixed(1)}`;
            pen = true;
          }
          return (
            <>
              {params.rocks.map((r, i) => <ellipse key={i} cx={m.sx(r.x)} cy={m.sy(r.y)} rx={Math.abs(m.sx(r.r) - m.sx(0))} ry={Math.abs(m.sy(r.r) - m.sy(0))} className={`rock ${hits.rocks[i] ? 'hit' : ''}`} />)}
              <path d={d} className={`flight ${won ? 'won' : ''}`} />
              {params.stars.map((s, i) => <path key={i} d={STAR} transform={`translate(${m.sx(s.x)} ${m.sy(s.y)}) scale(${hits.stars[i] ? 13 : 10.5})`} className={`star ${hits.stars[i] ? 'got' : ''}`} />)}
            </>
          );
        }}
      </Plane>
      <p className="curve-eq" aria-hidden="true">y = <ExprText expr={params.expr} values={state.values} locale={locale} /></p>
      {!readOnly && params.params.map((q) => (
        <div className="slider-row" key={q.id}>
          <label htmlFor={`cv-${q.id}`} style={{ fontWeight: 700, fontStyle: 'italic' }}>{q.id}</label>
          <input id={`cv-${q.id}`} type="range" min={q.min} max={q.max} step={q.step} value={state.values[q.id]} aria-valuetext={`${q.id} = ${formatNumber(state.values[q.id], locale)}`} onChange={(e) => dispatch({ type: 'set', id: q.id, value: Number(e.target.value) })} />
          <output htmlFor={`cv-${q.id}`}>{printed(formatNumber(state.values[q.id], locale))}</output>
        </div>
      ))}
      <GameLine tone={won ? 'won' : undefined} icon={won ? 'trophy' : 'star'}>{tr(locale, 'Sterne', 'Stars')} <b className="tnum">{n}/{params.stars.length}</b>{hits.rocks.some(Boolean) && <> · {tr(locale, 'Vorsicht, Felsen!', 'watch out, a rock!')}</>}</GameLine>
    </div>
  );
}

// ---------------- Hunts ----------------

export function HuntView(props: WidgetViewProps<HuntParams, HuntState>) {
  return props.params.mode === 'grid' ? <GridHunt {...props} /> : props.params.mode === 'valley' ? <ValleyHunt {...props} /> : <NumberHunt {...props} />;
}

function NumberHunt({ params, state, dispatch, readOnly, locale }: WidgetViewProps<HuntParams, HuntState>) {
  const { min, max, tries } = params;
  const [guess, setGuess] = useState(() => Math.max(min, Math.round(min + (max - min) * 0.2)));
  const over = state.found || state.probes.length >= tries;
  const pos = (v: number) => `${(100 * (v - min)) / Math.max(1, max - min)}%`;
  const last = state.probes[state.probes.length - 1];
  const f = (v: number) => formatNumber(v, locale);
  const step = (d: number) => setGuess((g) => Math.min(max, Math.max(min, g + d)));
  return (
    <div className="g-hunt" role="group" aria-label={huntWidget.describe(state, params, locale)}>
      <div className="hunt-track">
        <span className="rest" style={{ left: pos(state.lo), right: `calc(100% - ${pos(state.hi)})` }} />
        {state.probes.map((q, i) => <span key={i} className={`mark ${q.r === 0 ? 'hit' : q.r > 0 ? 'up' : 'down'}`} style={{ left: pos(q.x) }} title={f(q.x)} />)}
        {!over && !readOnly && <span className="here" style={{ left: pos(guess) }} />}
      </div>
      <div className="hunt-ends tnum"><span>{f(min)}</span><span>{tr(locale, `noch ${f(state.hi - state.lo + 1)} möglich`, `${f(state.hi - state.lo + 1)} still possible`)}</span><span>{f(max)}</span></div>
      <motion.p key={state.probes.length} className={`hunt-say ${last ? (last.r === 0 ? 'hit' : last.r > 0 ? 'up' : 'down') : ''}`} initial={{ scale: 0.85 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }}>
        {!last ? tr(locale, 'Wo fängst du an?', 'Where do you start?') : last.r === 0 ? `${f(last.x)} ✓` : last.r > 0 ? tr(locale, `${f(last.x)}? Höher! ↑`, `${f(last.x)}? Higher! ↑`) : tr(locale, `${f(last.x)}? Tiefer! ↓`, `${f(last.x)}? Lower! ↓`)}
      </motion.p>
      {!readOnly && !over && (
        <>
          <div className="hunt-pick">
            <button type="button" className="step-btn" onClick={() => step(-1)} aria-label="−1">−</button>
            <input type="range" min={min} max={max} value={guess} onChange={(e) => setGuess(Number(e.target.value))} aria-label={tr(locale, 'Dein Tipp', 'Your guess')} />
            <button type="button" className="step-btn" onClick={() => step(1)} aria-label="+1">+</button>
          </div>
          {/* a number that is already ruled out must not cost a try (a double tap would) */}
          <button type="button" className="btn primary block" disabled={guess < state.lo || guess > state.hi} onClick={() => dispatch({ type: 'probe', x: guess })}>{tr(locale, 'Raten:', 'Guess:')} <b className="tnum">{f(guess)}{params.unit ? ` ${params.unit}` : ''}</b></button>
        </>
      )}
      <GameLine tone={over ? (state.found ? 'won' : 'lost') : undefined} icon={over ? (state.found ? 'trophy' : 'alert') : undefined}>{over ? (state.found ? tr(locale, `Gefunden nach ${state.probes.length} Versuchen.`, `Found after ${state.probes.length} tries.`) : tr(locale, `Es war noch zu viel übrig: ${f(state.lo)} bis ${f(state.hi)}.`, `Too much was left: ${f(state.lo)} to ${f(state.hi)}.`)) : <>{tr(locale, 'Versuche', 'Tries')} <Tries total={tries} used={state.probes.length} locale={locale} /></>}</GameLine>
    </div>
  );
}

function GridHunt({ params, state, dispatch, readOnly, locale }: WidgetViewProps<HuntParams, HuntState>) {
  const C = 36;
  const M = 14;
  const { cols, rows, tries } = params;
  const over = state.found || state.probes.length >= tries;
  const W = cols * C + M;
  const H = rows * C + M;
  const c = (v: number) => M + v * C + C / 2;
  return (
    <div className="g-hunt" role="group" aria-label={huntWidget.describe(state, params, locale)}>
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="board sea">
          <clipPath id="sea"><rect x={M} y={M} width={cols * C} height={rows * C} /></clipPath>
          {Array.from({ length: cols }, (_v, i) => <text key={`c${i}`} x={c(i)} y={M - 4} className="lab">{String.fromCharCode(65 + i)}</text>)}
          {Array.from({ length: rows }, (_v, i) => <text key={`r${i}`} x={M - 7} y={c(i) + 3.5} className="lab">{i + 1}</text>)}
          <g clipPath="url(#sea)" aria-hidden="true">
            {state.probes.map((q, i) => (params.metric === 'steps'
              ? <path key={i} d={`M${c(q.x)},${c(q.y!) - q.r * C} l${q.r * C},${q.r * C} l${-q.r * C},${q.r * C} l${-q.r * C},${-q.r * C} Z`} className={`ring k${i % 4}`} />
              : <circle key={i} cx={c(q.x)} cy={c(q.y!)} r={q.r * C} className={`ring k${i % 4}`} />))}
          </g>
          {Array.from({ length: cols * rows }, (_v, i) => {
            const x = i % cols;
            const y = Math.floor(i / cols);
            const q = state.probes.find((b) => b.x === x && b.y === y);
            const gold = over && params.treasure && params.treasure[0] === x && params.treasure[1] === y;
            const can = !readOnly && !over && !q;
            const go = () => can && dispatch({ type: 'probe', x, y });
            return (
              <g key={i} className={`sq ${q ? 'done' : ''} ${can ? 'can' : ''}`} role="button" tabIndex={can ? 0 : undefined} onClick={go} onKeyDown={press(go)} aria-label={`${String.fromCharCode(65 + x)}${y + 1}${q ? `: ${formatNumber(q.r, locale)}` : ''}`}>
                <rect x={M + x * C + 1.5} y={M + y * C + 1.5} width={C - 3} height={C - 3} rx="6" />
                {gold ? <text x={c(x)} y={c(y) + 7} fontSize="19" textAnchor="middle">💎</text> : q && <text x={c(x)} y={c(y) + 4.5} className={`dist k${state.probes.indexOf(q) % 4}`}>{formatNumber(q.r, locale)}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <GameLine tone={over ? (state.found ? 'won' : 'lost') : undefined} icon={over ? (state.found ? 'trophy' : 'alert') : undefined}>{over ? (state.found ? tr(locale, 'Gefunden!', 'Found it!') : tr(locale, 'Es blieb verborgen.', 'It stayed hidden.')) : <>{tr(locale, 'Versuche', 'Tries')} <Tries total={tries} used={state.probes.length} locale={locale} />{!state.probes.length && <> {tr(locale, 'Tippe ein Feld an.', 'Tap a square.')}</>}</>}</GameLine>
    </div>
  );
}

function ValleyHunt({ params, state, dispatch, readOnly, locale }: WidgetViewProps<HuntParams, HuntState>) {
  const W = 340;
  const H = 200;
  const { min, max, tries } = params;
  const ref = useRef<SVGSVGElement>(null);
  const [x, setX] = useState(min + (max - min) * 0.12);
  const over = state.found || state.probes.length >= tries;
  const hs = Array.from({ length: 121 }, (_v, i) => huntHeight(params, min + ((max - min) * i) / 120));
  const lo = Math.min(...hs);
  const hi = Math.max(...hs);
  const sx = (v: number) => 12 + ((v - min) / (max - min)) * (W - 24);
  const sy = (v: number) => 22 + ((hi - v) / Math.max(1e-9, hi - lo)) * (H - 52);
  const f = (v: number) => formatNumber(Math.round(v * 100) / 100, locale);
  const last = state.probes[state.probes.length - 1];
  const aim = (e: React.PointerEvent) => {
    const p = svgPoint(e, ref.current!, W, H);
    setX(Math.round(Math.min(max, Math.max(min, min + ((p.x - 12) / (W - 24)) * (max - min))) * 100) / 100);
  };
  const path = hs.map((h, i) => `${i ? 'L' : 'M'}${sx(min + ((max - min) * i) / 120).toFixed(1)},${sy(h).toFixed(1)}`).join('');
  return (
    <div className="g-hunt" role="group" aria-label={huntWidget.describe(state, params, locale)}>
      <div className="svg-wrap">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="board fog" style={{ touchAction: 'none' }} onPointerDown={!readOnly && !over ? (e) => { (e.target as Element).setPointerCapture?.(e.pointerId); aim(e); } : undefined} onPointerMove={!readOnly && !over ? (e) => { if (e.buttons) aim(e); } : undefined}>
          <line x1="12" x2={W - 12} y1={H - 18} y2={H - 18} className="base" />
          {over && <motion.path d={`${path} L${W - 12},${H - 18} L12,${H - 18} Z`} className="land" initial={{ opacity: 0 }} animate={{ opacity: 1 }} />}
          {over && <circle cx={sx(huntMinimum(params))} cy={sy(lo)} r="6" className="low" />}
          {state.probes.map((q, i) => {
            const k = ((q.slope ?? 0) * (max - min)) / (W - 24);
            const dy = (k * (H - 52)) / Math.max(1e-9, hi - lo);
            const n = 24 / Math.hypot(1, dy);
            return (
              <g key={i} className={i === state.probes.length - 1 ? 'probe now' : 'probe'}>
                <line x1={sx(q.x) - n} x2={sx(q.x) + n} y1={sy(q.r) + dy * n} y2={sy(q.r) - dy * n} />
                <circle cx={sx(q.x)} cy={sy(q.r)} r="4.5" />
              </g>
            );
          })}
          {!over && !readOnly && <g className="drop"><line x1={sx(x)} x2={sx(x)} y1="10" y2={H - 18} /><circle cx={sx(x)} cy={H - 18} r="10" /></g>}
        </svg>
      </div>
      {last && <p className="hunt-say small-say">{tr(locale, 'Höhe', 'Height')} <b className="tnum">{f(last.r)}</b> · {tr(locale, 'Steigung', 'slope')} <b className="tnum">{f(last.slope ?? 0)}</b> {Math.abs(last.slope ?? 0) < 0.03 ? tr(locale, '(flach)', '(flat)') : (last.slope ?? 0) > 0 ? tr(locale, '(steigt nach rechts)', '(rises to the right)') : tr(locale, '(fällt nach rechts)', '(falls to the right)')}</p>}
      {!readOnly && !over && <button type="button" className="btn primary block" disabled={last?.x === x} onClick={() => dispatch({ type: 'probe', x })}>{tr(locale, 'Messen bei', 'Probe at')} <b className="tnum">{printed(f(x))}</b></button>}
      <GameLine tone={over ? (state.found ? 'won' : 'lost') : undefined} icon={over ? (state.found ? 'trophy' : 'alert') : undefined}>{over ? (state.found ? tr(locale, 'Tiefster Punkt gefunden!', 'Lowest point found!') : tr(locale, 'Das Tal lag woanders.', 'The valley was elsewhere.')) : <>{tr(locale, 'Versuche', 'Tries')} <Tries total={tries} used={state.probes.length} locale={locale} /></>}</GameLine>
    </div>
  );
}

// ---------------- Jugs ----------------

export function JugsView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<JugsParams, JugsState>) {
  const [sel, setSel] = useState<number | null>(null);
  const won = state.now.includes(params.goal);
  const over = won || state.moves >= params.maxMoves;
  const big = Math.max(...params.jugs);
  const tap = (i: number) => {
    if (readOnly || over) return;
    if (sel === null) return setSel(state.now[i] > 0 ? i : null);
    if (sel !== i) dispatch({ type: 'pour', from: sel, to: i });
    setSel(null);
  };
  return (
    <div className="g-jugs" role="group" aria-label={jugsWidget.describe(state, params, locale)}>
      <div className="jugs">
        {params.jugs.map((cap, i) => (
          <div className="jug-col" key={i}>
            <button type="button" className={`jug ${sel === i ? 'sel' : ''} ${sel !== null && sel !== i ? 'to' : ''} ${state.now[i] === params.goal ? 'goal' : ''}`} style={{ height: 60 + (120 * cap) / big }} onClick={() => tap(i)} disabled={readOnly || over} aria-pressed={sel === i} aria-label={tr(locale, `Krug ${cap} ${params.unit}, darin ${state.now[i]}`, `jug of ${cap} ${params.unit}, holding ${state.now[i]}`)}>
              <motion.span className="water" initial={false} animate={{ height: `${(100 * state.now[i]) / cap}%` }} transition={{ type: 'spring', stiffness: 120, damping: 18 }} />
              <span className="lvl tnum">{state.now[i]}</span>
              {Array.from({ length: cap - 1 }, (_v, k) => <i key={k} style={{ bottom: `${(100 * (k + 1)) / cap}%` }} />)}
            </button>
            <span className="cap tnum">{cap} {params.unit}</span>
            {params.tap && !readOnly && !over && (
              <span className="jug-act">
                <button type="button" onClick={() => { dispatch({ type: 'fill', i }); setSel(null); }} disabled={state.now[i] === cap}>{tr(locale, 'Füllen', 'Fill')}</button>
                <button type="button" onClick={() => { dispatch({ type: 'empty', i }); setSel(null); }} disabled={state.now[i] === 0}>{tr(locale, 'Leeren', 'Empty')}</button>
              </span>
            )}
          </div>
        ))}
      </div>
      <GameLine tone={over ? (won ? 'won' : 'lost') : undefined} icon={over ? (won ? 'trophy' : 'alert') : 'target'} action={!readOnly && state.moves > 0 ? <MiniButton icon="reset" label={tr(locale, 'Neu', 'Restart')} onClick={() => { dispatch({ type: 'reset' }); setSel(null); }} /> : undefined}>
        {won ? tr(locale, `Genau ${params.goal} ${params.unit}!`, `Exactly ${params.goal} ${params.unit}!`) : sel !== null ? tr(locale, 'Wohin gießen? Tippe einen anderen Krug an.', 'Pour where? Tap another jug.') : <>{tr(locale, `Gesucht: ${params.goal} ${params.unit}`, `Wanted: ${params.goal} ${params.unit}`)} · {tr(locale, 'Zug', 'move')} <b className="tnum">{state.moves}/{params.maxMoves}</b></>}
      </GameLine>
    </div>
  );
}

// ---------------- River ----------------

export function RiverView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<RiverParams, RiverState>) {
  const won = state.far.length === params.cargo.length;
  const over = won || state.broken !== null || state.moves >= params.maxMoves;
  const bank = (side: 'near' | 'far') => params.cargo.filter((c) => (state.far.includes(c.id) ? 'far' : 'near') === side && !state.aboard.includes(c.id));
  const chip = (c: RiverParams['cargo'][number], can: boolean) => (
    <motion.button layout layoutId={`cargo-${c.id}`} key={c.id} type="button" className="cargo" disabled={!can} onClick={() => dispatch({ type: 'board', id: c.id })} aria-label={c.label} transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
      <span aria-hidden="true">{c.icon}</span><small>{c.label}</small>
    </motion.button>
  );
  const live = !readOnly && !over;
  // a group of its own: two boards on screen at once (the next round sliding in) must not share passengers
  const group = useId();
  return (
    <div className="g-river" role="group" aria-label={riverWidget.describe(state, params, locale)}>
      <LayoutGroup id={group}><div className="river">
        <div className="bank">{bank('far').map((c) => chip(c, live && state.boat === 'far'))}<em>{tr(locale, 'Ziel', 'Goal')}</em></div>
        <div className="water-w">
          <motion.div className="boat" initial={false} animate={{ y: state.boat === 'near' ? 46 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 18 }}>
            <span className="driver" aria-hidden="true">{params.driver.icon}</span>
            {state.aboard.map((id) => chip(params.cargo.find((c) => c.id === id)!, live))}
            {Array.from({ length: params.seats - state.aboard.length }, (_v, i) => <span key={i} className="seat" />)}
          </motion.div>
        </div>
        <div className="bank near">{bank('near').map((c) => chip(c, live && state.boat === 'near'))}</div>
      </div></LayoutGroup>
      {live && <button type="button" className="btn primary block" onClick={() => dispatch({ type: 'cross' })}>{state.boat === 'near' ? '↑' : '↓'} {tr(locale, 'Übersetzen', 'Cross')}</button>}
      <GameLine tone={over ? (won ? 'won' : 'lost') : undefined} icon={over ? (won ? 'trophy' : 'alert') : undefined} action={!readOnly && state.moves > 0 ? <MiniButton icon="reset" label={tr(locale, 'Neu', 'Restart')} onClick={() => dispatch({ type: 'reset' })} /> : undefined}>
        {won ? tr(locale, `Alle drüben nach ${state.moves} Fahrten!`, `Everybody across after ${state.moves} crossings!`) : state.broken !== null ? params.never[state.broken].why : <>{tr(locale, 'Fahrt', 'Crossing')} <b className="tnum">{state.moves}/{params.maxMoves}</b> · {tr(locale, 'Tippe an, wer mitfährt.', 'Tap who comes along.')}</>}
      </GameLine>
    </div>
  );
}

// ---------------- Molecules ----------------

const ATOM: Record<string, [string, string]> = { H: ['#eef1f6', '#1f2937'], C: ['#3f4756', '#ffffff'], O: ['#e5484d', '#ffffff'], N: ['#3b6ef5', '#ffffff'], S: ['#e8b10e', '#1f2937'], P: ['#f97316', '#ffffff'], Cl: ['#22a559', '#ffffff'], F: ['#5ccf8a', '#10291c'], Br: ['#9a3412', '#ffffff'], I: ['#7c3aed', '#ffffff'], Na: ['#8b5cf6', '#ffffff'], K: ['#a855f7', '#ffffff'], Ca: ['#65a30d', '#ffffff'], Mg: ['#15803d', '#ffffff'], Fe: ['#c2410c', '#ffffff'], Cu: ['#b45309', '#ffffff'], Al: ['#94a3b8', '#1f2937'], Si: ['#c9a26b', '#1f2937'], Zn: ['#64748b', '#ffffff'], Ag: ['#cbd5e1', '#1f2937'], Mn: ['#9333ea', '#ffffff'], Cr: ['#0d9488', '#ffffff'], Pb: ['#475569', '#ffffff'], B: ['#f0abfc', '#3b0764'] };
export const atomColor = (el: string): [string, string] => ATOM[el] ?? ['#8279ff', '#ffffff'];

export function BondsView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<BondsParams, BondsState>) {
  const links = bondLinks(params);
  const xs = params.atoms.map((a) => a.x);
  const ys = params.atoms.map((a) => a.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const spanX = Math.max(1, Math.max(...xs) - x0);
  const spanY = Math.max(...ys) - y0;
  const S = Math.min(78, 290 / spanX);
  const R = params.style === 'islands' ? 17 : 19;
  const pad = R + 8;
  const W = spanX * S + 2 * pad;
  const H = spanY * S + 2 * pad;
  const X = (i: number) => pad + (params.atoms[i].x - x0) * S;
  const Y = (i: number) => pad + (params.atoms[i].y - y0) * S;
  const missing = params.atoms.reduce((n, _a, i) => n + Math.max(0, bondsWanted(params, i) - bondsAt(params, state, i)), 0);
  const won = bondsWidget.isSolved!(state, params);
  return (
    <div className="g-bonds" role="group" aria-label={bondsWidget.describe(state, params, locale)}>
      <div className="svg-wrap" style={{ maxWidth: Math.min(440, W * 1.35), margin: '0 auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="board">
          {links.map(([a, b], k) => {
            const o = state.order[k];
            const dx = X(b) - X(a);
            const dy = Y(b) - Y(a);
            const len = Math.hypot(dx, dy);
            const nx = -dy / len;
            const ny = dx / len;
            const go = () => !readOnly && dispatch({ type: 'set', link: k, order: (o + 1) % (params.maxOrder + 1) });
            return (
              <g key={k} className={`bond ${o ? 'on' : ''} ${readOnly ? '' : 'can'}`} role="button" tabIndex={readOnly ? undefined : 0} onClick={go} onKeyDown={press(go)} aria-label={tr(locale, `Bindung ${params.atoms[a].el}–${params.atoms[b].el}: ${o}`, `bond ${params.atoms[a].el}–${params.atoms[b].el}: ${o}`)}>
                <line x1={X(a)} y1={Y(a)} x2={X(b)} y2={Y(b)} className="hit" />
                {o === 0 ? <line x1={X(a)} y1={Y(a)} x2={X(b)} y2={Y(b)} className="hint" /> : Array.from({ length: o }, (_v, i) => {
                  const off = (i - (o - 1) / 2) * 6.5;
                  return <line key={i} x1={X(a) + nx * off} y1={Y(a) + ny * off} x2={X(b) + nx * off} y2={Y(b) + ny * off} className="line" />;
                })}
              </g>
            );
          })}
          {params.atoms.map((a, i) => {
            const have = bondsAt(params, state, i);
            const want = bondsWanted(params, i);
            const [bg, fg] = params.style === 'islands' ? ['var(--surface)', 'var(--ink)'] : atomColor(a.el);
            return (
              <g key={i} transform={`translate(${X(i)} ${Y(i)})`} className={`atom ${have === want ? 'full' : have > want ? 'over' : ''}`} pointerEvents="none">
                <circle r={R} fill={bg} />
                <text textAnchor="middle" dominantBaseline="central" fill={fg}>{a.el}</text>
                {have !== want && params.style === 'atoms' && Array.from({ length: Math.min(4, Math.abs(want - have)) }, (_v, k) => <circle key={k} cx={-((Math.min(4, Math.abs(want - have)) - 1) * 3.4) + k * 6.8} cy={R + 1} r="2.6" className="free" />)}
              </g>
            );
          })}
        </svg>
      </div>
      <GameLine tone={won ? 'won' : undefined} icon={won ? 'trophy' : params.style === 'islands' ? 'target' : 'puzzle'} action={!readOnly && state.order.some((x) => x > 0) ? <MiniButton icon="reset" label={tr(locale, 'Alle lösen', 'Remove all')} onClick={() => dispatch({ type: 'reset' })} /> : undefined}>
        {won ? (params.name ? `${params.name} ✓` : tr(locale, 'Alles passt!', 'Everything fits!')) : missing ? tr(locale, `Noch ${missing} freie Plätze. Tippe auf die Linien.`, `${missing} free places left. Tap the lines.`) : tr(locale, 'Fast – schau, wo etwas zu viel ist.', 'Almost – look where there is too much.')}
      </GameLine>
    </div>
  );
}

