/** Games with symbols and cards: rewriting, code breaking, equations, conveyor, memory, merging, quantum lab, duel. */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  atomsOf,
  codeAnswer,
  codeColors,
  codebreakWidget,
  duelScore,
  duelWidget,
  memoryText,
  memoryWidget,
  mergeWidget,
  qubitRun,
  qubitWidget,
  reactionCounts,
  reactionSpecies,
  reactionWidget,
  rewriteMoves,
  rewriteShow,
  rewriteWidget,
  streamWidget,
  streamWrong,
  type Amp,
  type CodeParams,
  type CodeState,
  type DuelMove,
  type DuelParams,
  type DuelState,
  type MemoryParams,
  type MemoryState,
  type MergeDir,
  type MergeParams,
  type MergeState,
  type QubitParams,
  type QubitState,
  type ReactionParams,
  type ReactionState,
  type RewriteMove,
  type RewriteParams,
  type RewriteState,
  type StreamParams,
  type StreamState,
} from '@lumen/engine';
import { Icon } from '../components/ui.tsx';
import { inline } from '../lib/markdown.tsx';
import { spokenLabel } from '../lib/voice.ts';
import { atomColor } from './ArcadeBoards.tsx';
import { GameLine, MiniButton, Tries } from './arcade.tsx';
import { tr, type WidgetViewProps } from './types.ts';

const reduced = () => document.documentElement.dataset.motion === 'reduce' || (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);

// ---------------- Rewriting ----------------

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
/** Pattern letters on the rule cards: ?x and *x are shown as a coloured x. */
function Pattern({ text, params }: { text: string; params: RewriteParams }) {
  const list = words(text);
  if (!list.length) return <span className="sym empty">∅</span>;
  return (
    <>
      {list.map((w, i) => {
        if (w === '^' && i === 0) return <span key={i} className="edge-mark">▏</span>;
        if (w === '$' && i === list.length - 1) return <span key={i} className="edge-mark">▕</span>;
        const v = w.length > 1 && (w[0] === '?' || w[0] === '*');
        return <span key={i} className={`sym ${v ? `var ${w[0] === '*' ? 'run' : ''}` : ''}`}>{v ? w.slice(1) : rewriteShow(params, w)}</span>;
      })}
    </>
  );
}

export function RewriteView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<RewriteParams, RewriteState>) {
  const [rule, setRule] = useState<number | null>(null);
  const [no, setNo] = useState<number | null>(null);
  const moves = rewriteMoves(state.row, params);
  const won = state.row.join(' ') === words(params.target).join(' ');
  const spent = params.maxMoves !== undefined && state.history.length >= params.maxMoves;
  const live = !readOnly && !won && !spent;
  const options = rule === null ? [] : moves.filter((m) => m.rule === rule);
  const play = (m: RewriteMove) => {
    dispatch({ type: 'apply', rule: m.rule, at: m.at, ...(m.back ? { back: true } : {}) });
    setRule(null);
  };
  const tap = (i: number) => {
    if (!live) return;
    const own = moves.filter((m) => m.rule === i);
    if (!own.length) {
      setNo(i);
      setTimeout(() => setNo(null), 450);
      return;
    }
    if (own.length === 1) play(own[0]);
    else setRule(rule === i ? null : i);
  };
  return (
    <div className="g-rewrite" role="group" aria-label={rewriteWidget.describe(state, params, locale)}>
      <div className="rw-goal"><span>{tr(locale, 'Ziel', 'Target')}</span><div className="rw-row small-row">{words(params.target).map((s, i) => <span key={i} className="sym">{rewriteShow(params, s)}</span>)}</div></div>
      <div className={`rw-row main-row ${won ? 'won' : ''}`} aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          {state.row.map((s, i) => (
            <motion.span key={`${i}-${s}-${state.history.length}`} className="sym" initial={reduced() ? false : { scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 26, delay: Math.min(0.2, i * 0.012) }}>{rewriteShow(params, s)}</motion.span>
          ))}
        </AnimatePresence>
      </div>
      {rule !== null && live ? (
        <div className="rw-where">
          <p>{tr(locale, 'An welcher Stelle?', 'In which place?')}</p>
          {options.map((m, i) => (
            <button key={i} type="button" className="rw-opt" onClick={() => play(m)}>
              {state.row.map((s, k) => <span key={k} className={`sym ${k >= m.at && k < m.at + m.len ? 'here' : ''}`}>{rewriteShow(params, s)}</span>)}
              {m.len === 0 && <span className="sym here">+</span>}
            </button>
          ))}
          <button type="button" className="btn small quiet" onClick={() => setRule(null)}>{tr(locale, 'Andere Regel', 'Another rule')}</button>
        </div>
      ) : (
        <div className="rw-rules">
          {params.rules.map((r, i) => {
            const can = moves.some((m) => m.rule === i);
            return (
              <button key={i} type="button" className={`rw-rule ${can ? '' : 'off'} ${no === i ? 'no' : ''}`} onClick={() => tap(i)} disabled={!live} aria-disabled={!can}>
                {r.name && <small>{r.name}</small>}
                <span className="rw-eq"><Pattern text={r.from} params={params} /><b>{r.both ? '⇄' : '→'}</b><Pattern text={r.to} params={params} /></span>
              </button>
            );
          })}
        </div>
      )}
      <GameLine tone={won ? 'won' : spent ? 'lost' : undefined} icon={won ? 'trophy' : undefined} action={!readOnly && state.history.length > 0 ? <MiniButton icon="undo" label={tr(locale, 'Schritt zurück', 'Undo')} onClick={() => { setRule(null); dispatch({ type: 'undo' }); }} /> : undefined}>
        {won ? tr(locale, `Geschafft in ${state.history.length} Schritten.`, `Done in ${state.history.length} steps.`) : <>{tr(locale, 'Schritte', 'Steps')} <b className="tnum">{state.history.length}{params.maxMoves !== undefined ? `/${params.maxMoves}` : ''}</b>{!state.history.length && !readOnly && <> · {tr(locale, 'Tippe eine Regel an.', 'Tap a rule.')}</>}</>}
      </GameLine>
    </div>
  );
}

// ---------------- Code breaking ----------------

const CODE_COLORS = ['#5145f0', '#f59e0b', '#0f9d58', '#e5484d', '#0ea5e9', '#a855f7', '#64748b', '#ec4899'];
const CODE_SHAPES = ['●', '▲', '■', '◆', '★', '✚', '⬟', '♥'];

export function CodebreakView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<CodeParams, CodeState>) {
  const n = params.secret.length;
  const won = state.guesses.some((g) => g.every((v, i) => v === params.secret[i]));
  const over = won || state.guesses.length >= params.tries;
  const live = !readOnly && !over;
  const free = state.current.findIndex((v) => v === null);
  const peg = (v: number | null, key: number | string, onClick?: () => void) => (
    <button key={key} type="button" className={`peg-c ${v === null ? 'hole' : ''}`} style={v === null ? undefined : { ['--c' as string]: CODE_COLORS[v % 8] }} onClick={onClick} disabled={!onClick} aria-label={v === null ? tr(locale, 'leer', 'empty') : (params.symbols?.[v] ?? CODE_SHAPES[v])}>{v === null ? '' : (params.symbols?.[v] ?? CODE_SHAPES[v])}</button>
  );
  const row = (g: number[], key: string) => {
    const r = codeAnswer(params.secret, g);
    return (
      <motion.div className="code-row" key={key} initial={reduced() ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
        <span className="pegs">{g.map((v, i) => peg(v, i))}</span>
        <span className="answer" role="img" aria-label={tr(locale, `${r.exact} richtig am Platz, ${r.near} am falschen Platz`, `${r.exact} in place, ${r.near} misplaced`)}>
          {Array.from({ length: n }, (_v, i) => <i key={i} className={i < r.exact ? 'exact' : i < r.exact + r.near ? 'near' : ''} />)}
        </span>
      </motion.div>
    );
  };
  return (
    <div className="g-code" role="group" aria-label={codebreakWidget.describe(state, params, locale)}>
      <p className="code-key"><i className="exact" /> {tr(locale, 'richtig am Platz', 'right place')} <i className="near" /> {tr(locale, 'richtig, falscher Platz', 'right, wrong place')}{params.distinct && <> · {tr(locale, 'nichts doppelt', 'no repeats')}</>}</p>
      <div className="code-board">
        {params.clues.map((g, i) => row(g, `c${i}`))}
        {state.guesses.map((g, i) => row(g, `g${i}`))}
        {live && (
          <div className="code-row now">
            <span className="pegs">{state.current.map((v, i) => peg(v, i, v === null ? undefined : () => dispatch({ type: 'set', slot: i, value: null })))}</span>
            <button type="button" className="btn small primary" disabled={free >= 0} onClick={() => dispatch({ type: 'submit' })}>{tr(locale, 'Testen', 'Try')}</button>
          </div>
        )}
        {over && !won && <div className="code-row secret"><span className="pegs">{params.secret.map((v, i) => peg(v, i))}</span><span className="small">{tr(locale, 'Das war der Code', 'That was the code')}</span></div>}
      </div>
      {live && <div className="code-palette">{Array.from({ length: codeColors(params) }, (_v, v) => peg(v, v, free < 0 ? undefined : () => dispatch({ type: 'set', slot: free, value: v })))}</div>}
      <GameLine tone={over ? (won ? 'won' : 'lost') : undefined} icon={over ? (won ? 'trophy' : 'lock') : 'lock'}>{won ? tr(locale, 'Geknackt!', 'Cracked!') : over ? tr(locale, 'Nicht geknackt.', 'Not cracked.') : <>{tr(locale, 'Versuche', 'Tries')} <Tries total={params.tries} used={state.guesses.length} locale={locale} /></>}</GameLine>
    </div>
  );
}

// ---------------- Balancing equations ----------------

/** H2O → H₂O, SO4^2- → SO₄²⁻ */
export function Formula({ text }: { text: string }) {
  const [body, charge] = text.split('^');
  return <span className="formula">{body.split(/(\d+)/).map((x, i) => (/^\d+$/.test(x) ? <sub key={i}>{x}</sub> : x))}{charge && <sup>{charge.replace('-', '−')}</sup>}</span>;
}

/** A molecule as a small cluster of atoms: the heaviest partner in the middle, the rest around it. */
function Molecule({ formula, size }: { formula: string; size: number }) {
  const atoms = Object.entries(atomsOf(formula)).filter(([el]) => el !== '±').flatMap(([el, n]) => Array.from({ length: n }, () => el));
  const rank = (el: string) => (el === 'H' ? 0 : el === 'O' ? 1 : 2);
  const diatomic = atoms.length === 2;
  const sorted = [...atoms].sort((a, b) => rank(b) - rank(a));
  // hexagonal spiral: centre, then rings of six, twelve …
  const spot = (i: number): [number, number] => {
    if (diatomic) return [i ? 0.85 : -0.85, 0];
    if (i === 0) return [0, 0];
    let k = i - 1;
    let ring = 1;
    while (k >= ring * 6) k -= ring++ * 6;
    const outer = Math.min(ring * 6, sorted.length - 1 - 3 * ring * (ring - 1));
    const a = (k / outer) * 2 * Math.PI + (outer === 2 ? Math.PI / 5 : -Math.PI / 2);
    const bend = outer === 2 && k === 1 ? -0.4 * Math.PI : 0;
    return [1.45 * ring * Math.cos(a + bend), 1.45 * ring * Math.sin(a + bend)];
  };
  const pts = sorted.map((el, i) => ({ el, at: spot(i) }));
  const reach = Math.max(1.2, ...pts.map((p) => Math.hypot(...p.at))) + 1.05;
  return (
    <svg width={size} height={size} viewBox={`${-reach} ${-reach} ${2 * reach} ${2 * reach}`} aria-hidden="true">
      {pts.map((p, i) => <circle key={i} cx={p.at[0]} cy={p.at[1]} r={p.el === 'H' ? 0.72 : 0.98} fill={atomColor(p.el)[0]} stroke="rgb(0 0 0 / 0.22)" strokeWidth="0.1" />)}
    </svg>
  );
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export function ReactionView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<ReactionParams, ReactionState>) {
  const all = reactionSpecies(params);
  const counts = reactionCounts(params, state.n);
  const ok = counts.every((c) => c.left === c.right);
  const side = (from: number, list: string[]) => (
    <div className="rx-side">
      {list.map((f, k) => {
        const i = from + k;
        const n = state.n[i];
        return (
          <div className="rx-item" key={i}>
            <div className="rx-mols">{Array.from({ length: Math.min(n, 8) }, (_v, j) => <motion.span key={j} initial={reduced() ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 480, damping: 22 }}><Molecule formula={f} size={n > 4 ? 26 : n > 2 ? 36 : n > 1 ? 42 : 56} /></motion.span>)}{n > 8 && <small>+{n - 8}</small>}</div>
            <div className="rx-label"><b className="tnum">{n}</b> <Formula text={f} /></div>
            {!readOnly && (
              <div className="rx-step">
                <button type="button" onClick={() => dispatch({ type: 'set', i, n: n - 1 })} disabled={n <= 1} aria-label={tr(locale, `weniger ${f}`, `fewer ${f}`)}>−</button>
                <button type="button" onClick={() => dispatch({ type: 'set', i, n: n + 1 })} disabled={n >= params.max} aria-label={tr(locale, `mehr ${f}`, `more ${f}`)}>+</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
  return (
    <div className="g-reaction" role="group" aria-label={reactionWidget.describe(state, params, locale)}>
      <div className="rx">
        {side(0, params.left)}
        <span className="rx-arrow" aria-hidden="true">→</span>
        {side(params.left.length, params.right)}
      </div>
      <div className="rx-tally">
        {counts.map((c) => (
          <div key={c.el} className={c.left === c.right ? 'ok' : ''}>
            <span className="tnum">{c.left}</span>
            <span className="el" style={c.el === '±' ? undefined : { background: atomColor(c.el)[0], color: atomColor(c.el)[1] }}>{c.el}</span>
            <span className="tnum">{c.right}</span>
          </div>
        ))}
      </div>
      <p className={ok && state.n.reduce(gcd) > 1 ? 'small center' : 'sr-only'} aria-live="polite">{!ok ? '' : state.n.reduce(gcd) > 1 ? tr(locale, 'Ausgeglichen – es geht aber mit kleineren Zahlen.', 'Balanced – but smaller numbers work too.') : tr(locale, 'ausgeglichen', 'balanced')}</p>
      {all.length > 0 && params.names && <p className="small faint center">{all.map((f) => params.names?.[f]).filter(Boolean).join(' · ')}</p>}
    </div>
  );
}

// ---------------- Conveyor ----------------

export function StreamView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<StreamParams, StreamState>) {
  const i = state.picks.length;
  const wrong = streamWrong(state, params);
  const over = i >= params.cards.length || wrong > params.misses;
  const [on, setOn] = useState(false);
  const [calm, setCalm] = useState(() => reduced());
  /** The card just decided stays for a moment and shows whether it was right. */
  const [echo, setEcho] = useState<{ i: number; right: boolean } | null>(null);
  const [fall, setFall] = useState(0);
  const card = echo ? params.cards[echo.i] : params.cards[i];
  const live = !readOnly && on && !over && !echo;

  const decide = (lane: number) => {
    if (!live) return;
    const right = lane === params.cards[i].lane;
    setEcho({ i, right });
    dispatch(lane < 0 ? { type: 'miss' } : { type: 'pick', lane });
  };
  const act = useRef(decide);
  act.current = decide;

  useEffect(() => {
    if (!echo) return;
    const id = setTimeout(() => { setEcho(null); setFall(0); }, echo.right ? 420 : params.cards[echo.i].why ? 2400 : 1300);
    return () => clearTimeout(id);
  }, [echo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live || calm) return;
    let raf = 0;
    let last = performance.now();
    let at = 0;
    const tick = (now: number) => {
      // a background tab stops the clock instead of dropping every card at once
      at += Math.min(60, now - last) / (params.seconds * 1000);
      last = now;
      setFall(Math.min(1, at));
      if (at >= 1) act.current(-1);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, calm, i, params.seconds]);
  useEffect(() => {
    if (!live) return;
    const h = (e: KeyboardEvent) => {
      const lane = e.key === 'ArrowLeft' ? 0 : e.key === 'ArrowRight' ? params.lanes.length - 1 : e.key === 'ArrowDown' && params.lanes.length === 3 ? 1 : -1;
      if (lane >= 0) { e.preventDefault(); act.current(lane); }
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, [live, params.lanes.length]);

  const missed = over ? state.picks.flatMap((l, k) => (l !== params.cards[k].lane ? [params.cards[k]] : [])) : [];
  return (
    <div className="g-stream" role="group" aria-label={streamWidget.describe(state, params, locale)}>
      <div className="st-top">
        <span className="st-count tnum">{Math.min(i + (over ? 0 : 1), params.cards.length)}/{params.cards.length}</span>
        <Tries total={params.misses + 1} used={wrong} locale={locale} />
        {!readOnly && !over && <button type="button" className="st-calm" aria-pressed={calm} onClick={() => setCalm(!calm)}><Icon name="clock" size={14} /> {calm ? tr(locale, 'ohne Uhr', 'no clock') : tr(locale, 'mit Uhr', 'clock on')}</button>}
      </div>
      <div className={`st-field ${echo ? (echo.right ? 'right' : 'wrong') : ''}`}>
        {!over && !on && !readOnly && <button type="button" className="btn primary lg" onClick={() => setOn(true)}><Icon name="play" size={18} /> {tr(locale, 'Los!', 'Go!')}</button>}
        {!over && (on || readOnly) && card && (
          <div key={echo ? `e${echo.i}` : i} className={`st-card ${echo ? (echo.right ? 'ok' : 'bad') : ''}`} style={{ top: `${(calm ? 0.36 : echo ? fall : fall) * 62}%` }}>
            <strong>{inline(card.text, 'c')}</strong>
            {echo && !echo.right && <span>→ {params.lanes[card.lane]}{card.why ? `. ${card.why}` : ''}</span>}
          </div>
        )}
        {over && (
          <div className="st-over">
            <Icon name={wrong <= params.misses ? 'trophy' : 'alert'} size={26} />
            <strong>{wrong ? tr(locale, `${i - wrong} von ${i} richtig`, `${i - wrong} of ${i} right`) : tr(locale, 'Alles richtig!', 'All right!')}</strong>
            {missed.slice(0, 4).map((c) => <span key={c.text}>{inline(c.text, 'm')} → {params.lanes[c.lane]}</span>)}
          </div>
        )}
      </div>
      <div className="st-lanes" style={{ gridTemplateColumns: `repeat(${params.lanes.length}, 1fr)` }}>
        {params.lanes.map((l, lane) => <button key={l} type="button" className={`st-lane l${lane} ${echo && params.cards[echo.i].lane === lane ? 'is' : ''}`} disabled={!live} onClick={() => decide(lane)}>{inline(l, 'l')}</button>)}
      </div>
    </div>
  );
}

// ---------------- Memory ----------------

export function MemoryView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<MemoryParams, MemoryState>) {
  const cols = state.cards.length > 12 ? 4 : state.cards.length === 8 ? 4 : 3;
  const longest = Math.max(...params.pairs.flatMap((p) => [p.a.length, p.b.length]));
  const done = state.found.length === params.pairs.length;
  return (
    <div className="g-memory" role="group" aria-label={memoryWidget.describe(state, params, locale)}>
      <div className="mem" style={{ gridTemplateColumns: `repeat(${longest > 16 && cols === 4 ? 3 : cols}, 1fr)` }}>
        {state.cards.map((id, at) => {
          const found = state.found.includes(id >> 1);
          const up = found || state.up.includes(at) || params.open;
          const miss = state.up.length === 2 && state.up.includes(at);
          return (
            <button key={at} type="button" className={`mem-card ${up ? 'up' : ''} ${found ? 'found' : ''} ${miss ? 'miss' : ''} ${params.open && state.up.includes(at) ? 'pick' : ''}`} onClick={() => dispatch({ type: 'turn', at })} disabled={readOnly || found} aria-label={up ? spokenLabel(memoryText(params, id), locale) : tr(locale, `Karte ${at + 1}`, `card ${at + 1}`)}>
              <span className="mem-in"><span className="back" aria-hidden="true">?</span><span className="front">{inline(memoryText(params, id), 'm')}</span></span>
            </button>
          );
        })}
      </div>
      <GameLine tone={done ? 'won' : undefined} icon={done ? 'trophy' : undefined}>{tr(locale, 'Paare', 'Pairs')} <b className="tnum">{state.found.length}/{params.pairs.length}</b> · {tr(locale, 'Züge', 'turns')} <b className="tnum">{state.turns}</b></GameLine>
    </div>
  );
}

// ---------------- Merging ----------------

export function MergeView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<MergeParams, MergeState>) {
  const from = useRef<{ x: number; y: number } | null>(null);
  const won = state.best >= params.target;
  const live = !readOnly && !won && !state.stuck;
  const go = (dir: MergeDir) => live && dispatch({ type: 'push', dir });
  const n = params.size;
  return (
    <div className="g-merge" role="group" aria-label={mergeWidget.describe(state, params, locale)}>
      <div
        className="mg"
        tabIndex={live ? 0 : undefined}
        style={{ ['--n' as string]: n }}
        onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; (e.currentTarget as Element).setPointerCapture?.(e.pointerId); }}
        onPointerUp={(e) => {
          const a = from.current;
          from.current = null;
          if (!a) return;
          const dx = e.clientX - a.x;
          const dy = e.clientY - a.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
          go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
        }}
        onKeyDown={(e) => {
          const dir = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, MergeDir>)[e.key];
          if (dir) { e.preventDefault(); go(dir); }
        }}
      >
        {Array.from({ length: n * n }, (_v, i) => <span key={i} className="mg-cell" />)}
        {state.tiles.map((x) => (
          <motion.span
            key={x.id}
            className="mg-tile"
            style={{ ['--k' as string]: Math.min(1, x.k / Math.max(1, params.target)) }}
            data-top={x.k >= params.target || undefined}
            initial={reduced() ? false : { scale: 0.3, opacity: 0, left: `${((x.at % n) * 100) / n}%`, top: `${(Math.floor(x.at / n) * 100) / n}%` }}
            animate={{ scale: 1, opacity: 1, left: `${((x.at % n) * 100) / n}%`, top: `${(Math.floor(x.at / n) * 100) / n}%` }}
            transition={{ type: 'spring', stiffness: 520, damping: 36 }}
          ><span>{params.chain[x.k]}</span></motion.span>
        ))}
      </div>
      {live && <div className="mg-pad">{(['left', 'up', 'down', 'right'] as const).map((d) => <button key={d} type="button" onClick={() => go(d)} aria-label={tr(locale, { left: 'nach links', right: 'nach rechts', up: 'nach oben', down: 'nach unten' }[d], d)}>{{ left: '←', up: '↑', down: '↓', right: '→' }[d]}</button>)}</div>}
      <div className="mg-chain" aria-hidden="true">{params.chain.slice(0, params.target + 1).map((c, k) => <span key={k} className={k <= state.best ? 'on' : ''}>{c}</span>)}</div>
      <GameLine tone={won ? 'won' : state.stuck ? 'lost' : undefined} icon={won ? 'trophy' : state.stuck ? 'alert' : 'target'} action={!readOnly && state.moves > 0 && !won ? <MiniButton icon="reset" label={tr(locale, 'Neu', 'Restart')} onClick={() => dispatch({ type: 'reset' })} /> : undefined}>
        {won ? tr(locale, `${params.chain[params.target]} erreicht!`, `${params.chain[params.target]} reached!`) : state.stuck ? tr(locale, 'Kein Zug mehr möglich.', 'No move left.') : <>{tr(locale, `Ziel: ${params.chain[params.target]}`, `Goal: ${params.chain[params.target]}`)} · {tr(locale, 'Züge', 'moves')} <b className="tnum">{state.moves}{params.maxMoves ? `/${params.maxMoves}` : ''}</b></>}
      </GameLine>
    </div>
  );
}

// ---------------- Quantum lab ----------------

const GATE_HINT: Record<string, [string, string]> = { H: ['teilt auf', 'splits'], X: ['tauscht 0 und 1', 'swaps 0 and 1'], Z: ['dreht das Vorzeichen von 1', 'flips the sign of 1'], S: ['Vierteldrehung von 1', 'quarter turn of 1'], CX: ['tauscht nur, wenn der erste 1 ist', 'swaps only if the first is 1'], CZ: ['Vorzeichen nur bei 1 und 1', 'sign only for 1 and 1'] };
const signOf = ([re, im]: Amp) => (Math.hypot(re, im) < 1e-6 ? '' : Math.abs(im) < 1e-6 ? (re < 0 ? '−' : '+') : Math.abs(re) < 1e-6 ? (im < 0 ? '−i' : '+i') : '∠');

export function QubitView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<QubitParams, QubitState>) {
  const n = params.qubits;
  const [gate, setGate] = useState<string | null>(null);
  const [first, setFirst] = useState<number | null>(null);
  const now = qubitRun(n, state.ops);
  const want = qubitRun(n, params.target);
  const won = qubitWidget.isSolved!(state, params);
  const room = state.ops.length < params.start.length + params.maxGates;
  const live = !readOnly && !won && room;
  const two = gate === 'CX' || gate === 'CZ';
  const add = (op: string) => { dispatch({ type: 'add', op }); setGate(null); setFirst(null); };
  const pickGate = (g: string) => {
    if (n === 1) return add(`${g} 0`);
    setGate(gate === g ? null : g);
    setFirst(null);
  };
  const tapWire = (q: number) => {
    if (!gate) return;
    if (!two) return add(`${gate} ${q}`);
    if (first === null) return setFirst(q);
    if (first === q) return setFirst(null);
    add(gate === 'CZ' && first > q ? `CZ ${q} ${first}` : `${gate} ${first} ${q}`);
  };
  const slots = params.start.length + params.maxGates;
  return (
    <div className="g-qubit" role="group" aria-label={qubitWidget.describe(state, params, locale)}>
      <div className="q-states" data-n={n}>
        {now.map((a, i) => {
          const p = a[0] ** 2 + a[1] ** 2;
          const w = want[i][0] ** 2 + want[i][1] ** 2;
          const match = Math.abs(p - w) < 1e-6 && (params.onlyChances || signOf(a) === signOf(want[i]));
          return (
            <div key={i} className={`q-bar ${match ? 'ok' : ''}`}>
              <span className="q-sign">{p > 1e-6 ? signOf(a) : ''}</span>
              <span className="q-col"><motion.i className={signOf(a).startsWith('−') ? 'neg' : ''} initial={false} animate={{ height: `${p * 100}%` }} transition={{ type: 'spring', stiffness: 220, damping: 22 }} /><b style={{ height: `${w * 100}%` }}>{w > 1e-6 && !params.onlyChances && signOf(want[i]) !== '+' && <em>{signOf(want[i])}</em>}</b></span>
              <span className="q-pct tnum">{Math.round(p * 100)}%</span>
              <span className="q-ket">|{i.toString(2).padStart(n, '0')}⟩</span>
            </div>
          );
        })}
      </div>
      <p className="q-key"><i /> {tr(locale, 'jetzt', 'now')} <b /> {tr(locale, 'Ziel', 'target')}</p>
      <div className="q-wires">
        {Array.from({ length: n }, (_v, q) => (
          <button key={q} type="button" className={`q-wire ${gate ? 'open' : ''} ${first === q ? 'sel' : ''}`} onClick={() => tapWire(q)} disabled={!live || !gate} aria-label={tr(locale, `Qubit ${q + 1}`, `qubit ${q + 1}`)}>
            <span className="q-in">|0⟩</span>
            <span className="q-line">
              {Array.from({ length: slots }, (_w, k) => {
                const op = state.ops[k];
                if (!op) return <span key={k} className="q-slot" />;
                const [g, a, b] = op.split(' ');
                const ctl = b !== undefined;
                const here = Number(a) === q || Number(b) === q;
                if (!here) {
                  const between = ctl && q > Math.min(Number(a), Number(b)) && q < Math.max(Number(a), Number(b));
                  return <span key={k} className={`q-slot ${between ? 'through' : ''}`} />;
                }
                const up = ctl && q === Math.max(Number(a), Number(b));
                return <span key={k} className={`q-slot ${ctl ? (up ? 'link-up' : 'link-down') : ''}`}><motion.span initial={reduced() ? false : { scale: 0.4 }} animate={{ scale: 1 }} className={`q-gate ${k < params.start.length ? 'given' : ''} ${ctl && Number(a) === q ? 'ctl' : ''}`}>{ctl ? (Number(a) === q || g === 'CZ' ? '' : '⊕') : g}</motion.span></span>;
              })}
            </span>
          </button>
        ))}
      </div>
      {!readOnly && !won && (
        <>
          <div className="q-gates">{params.gates.map((g) => <button key={g} type="button" className={`q-pick ${gate === g ? 'sel' : ''}`} onClick={() => pickGate(g)} disabled={!room}><b>{g}</b><small>{tr(locale, ...GATE_HINT[g])}</small></button>)}</div>
        </>
      )}
      <GameLine tone={won ? 'won' : undefined} icon={won ? 'trophy' : undefined} action={!readOnly && state.ops.length > params.start.length ? <MiniButton icon="undo" label={tr(locale, 'Gatter zurück', 'Remove last gate')} onClick={() => dispatch({ type: 'undo' })} /> : undefined}>
        {won ? tr(locale, 'Genau der gesuchte Zustand!', 'Exactly the wanted state!') : gate ? (two ? (first === null ? tr(locale, 'Tippe zuerst das steuernde Qubit an.', 'Tap the controlling qubit first.') : tr(locale, 'Und jetzt das gesteuerte.', 'And now the controlled one.')) : tr(locale, 'Auf welches Qubit?', 'On which qubit?')) : <>{tr(locale, 'Gatter', 'Gates')} <b className="tnum">{state.ops.length - params.start.length}/{params.maxGates}</b>{!room && <> · {tr(locale, 'Nimm eins zurück.', 'Take one back.')}</>}</>}
      </GameLine>
    </div>
  );
}

// ---------------- Duel ----------------

const DUEL_FACE: Record<string, string> = { 'tit-for-tat': '🦊', 'always-cooperate': '🐑', 'always-defect': '🦈', grudger: '🐘', pavlov: '🐕', 'tit-for-two-tats': '🐢', alternate: '🦎' };

export function DuelView({ params, state, dispatch, readOnly, locale }: WidgetViewProps<DuelParams, DuelState>) {
  const names = params.moves ?? [tr(locale, 'Zusammenarbeiten', 'Cooperate'), tr(locale, 'Betrügen', 'Defect')];
  const [mine, other] = duelScore(params, state);
  const over = state.mine.length >= params.rounds;
  const won = over && mine >= params.goal;
  const last = state.mine.length - 1;
  const P = params.payoff;
  const cell = (k: 'cc' | 'cd' | 'dc' | 'dd') => <td className={last >= 0 && `${state.mine[last]}${state.theirs[last]}` === k ? 'now' : ''}><b className="tnum">{P[k][0]}</b> : <span className="tnum">{P[k][1]}</span></td>;
  const dot = (m: DuelMove, i: number) => <motion.i key={i} className={m} initial={reduced() ? false : { scale: 0 }} animate={{ scale: 1 }} title={names[m === 'c' ? 0 : 1]} />;
  return (
    <div className="g-duel" role="group" aria-label={duelWidget.describe(state, params, locale)}>
      <div className="du-top">
        <div className="du-who"><span aria-hidden="true">🙂</span><strong>{tr(locale, 'Du', 'You')}</strong><b className="tnum">{mine}</b></div>
        <div className="du-log" aria-hidden="true">
          <span>{state.mine.map(dot)}{Array.from({ length: params.rounds - state.mine.length }, (_v, i) => <i key={`e${i}`} />)}</span>
          <span>{state.theirs.map(dot)}{Array.from({ length: params.rounds - state.theirs.length }, (_v, i) => <i key={`e${i}`} />)}</span>
        </div>
        <div className="du-who"><span aria-hidden="true">{DUEL_FACE[params.opponent]}</span><strong>{params.name ?? tr(locale, 'Gegner', 'Opponent')}</strong><b className="tnum">{other}</b></div>
      </div>
      <div className="du-goal"><span style={{ width: `${Math.min(100, (100 * mine) / params.goal)}%` }} /><em className="tnum">{tr(locale, `Ziel ${params.goal}`, `goal ${params.goal}`)}</em></div>
      <table className="du-table">
        <thead><tr><th>{tr(locale, 'Du ↓ · Gegner →', 'you ↓ · they →')}</th><th><i className="c" /><span>{names[0]}</span></th><th><i className="d" /><span>{names[1]}</span></th></tr></thead>
        <tbody><tr><th><i className="c" /><span>{names[0]}</span></th>{cell('cc')}{cell('cd')}</tr><tr><th><i className="d" /><span>{names[1]}</span></th>{cell('dc')}{cell('dd')}</tr></tbody>
      </table>
      {!readOnly && !over && <div className="du-moves">{(['c', 'd'] as const).map((m) => <button key={m} type="button" className={`btn lg ${m}`} onClick={() => dispatch({ type: 'play', move: m })}>{names[m === 'c' ? 0 : 1]}</button>)}</div>}
      <GameLine tone={over ? (won ? 'won' : 'lost') : undefined} icon={over ? (won ? 'trophy' : 'alert') : undefined}>{over ? tr(locale, `${mine} Punkte von ${params.goal}.`, `${mine} points of ${params.goal}.`) : <>{tr(locale, 'Runde', 'Round')} <b className="tnum">{state.mine.length + 1}/{params.rounds}</b></>}</GameLine>
    </div>
  );
}
