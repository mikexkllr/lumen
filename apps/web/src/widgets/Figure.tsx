/**
 * The figure widget – a picture for a task (see packages/engine/src/widgets/figure.ts).
 * Scenes that are laid out as text and boxes live here; the drawn ones in FigureSvg.tsx.
 * The whole picture is hidden from screen readers: the widget's describe() says what it shows.
 */
import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { barTotal, columnDigits, figureText, formatNumber, type FigureLabel, type FigureOf, type FigureParams, type FigureScene } from '@lumen/engine';
import { DisplayMath, inline } from '../lib/markdown.tsx';
import { CellScene } from './FigureBio.tsx';
import { GatesScene, OpampScene, TransistorScene } from './FigureElectronics.tsx';
import { AtomScene, BeakerScene, CircuitScene, ForcesScene, MoleculeScene, NetScene, NodesScene, PieScene, PlotScene, ScaleScene, ShapesScene, UrnScene, VennScene, tc } from './FigureSvg.tsx';
import { AnglesScene, AreaScene, BlocksScene, ClockScene, FractionsScene, LeverScene } from './FigureMath.tsx';
import { LensScene, MotionScene, OrbitScene, PendulumScene, RayScene } from './FigurePhysics.tsx';
import { printed } from './Plane.tsx';
import type { WidgetViewProps } from './types.ts';

type SceneProps<S extends FigureScene> = { p: FigureOf<S>; locale: string };

/** A label as rich text: Markdown and $math$ work inside figures made of HTML. */
function Rich({ v, locale, k = 'f' }: { v: FigureLabel | undefined; locale: string; k?: string }) {
  if (v === undefined) return null;
  return <>{inline(figureText(v, locale), k)}</>;
}

type TapeFit = 'in' | 'narrow' | 'out';
let tapeCanvas: CanvasRenderingContext2D | null | undefined;

/**
 * How each part's text fits the part as it is drawn: in normal type, in small type, or not at
 * all (then it goes above the bar). Measured after layout – row labels and screen width change
 * how wide a part really is; without a canvas (tests) it stays with the estimate.
 */
function useTapeFit(drawn: { text?: FigureLabel }[][], locale: string, deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ parts: TapeFit[][]; pxPerPct: number[] } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    if (tapeCanvas === undefined) {
      try {
        tapeCanvas = document.createElement('canvas').getContext('2d');
      } catch {
        tapeCanvas = null;
      }
    }
    const ctx = tapeCanvas;
    if (!ctx) return;
    const measure = () => {
      const family = getComputedStyle(el).fontFamily;
      const bars = [...el.querySelectorAll<HTMLElement>(':scope > .tape-row .tape-bar')];
      if (bars.length !== drawn.length) return;
      const parts = bars.map((bar, ri) =>
        [...bar.children].map((part, i): TapeFit => {
          const text = figureText(drawn[ri][i]?.text, locale);
          if (!text) return 'in';
          const room = (part as HTMLElement).clientWidth - 8;
          ctx.font = `650 15px ${family}`;
          if (ctx.measureText(text).width <= room) return 'in';
          ctx.font = `650 12px ${family}`;
          return ctx.measureText(text).width <= room + 4 ? 'narrow' : 'out';
        }),
      );
      const pxPerPct = bars.map((bar) => bar.clientWidth / 100);
      setFit((old) => (old && JSON.stringify(old) === JSON.stringify({ parts, pxPerPct }) ? old : { parts, pxPerPct }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ref, fit };
}

function TapeScene({ p, locale }: SceneProps<'tape'>) {
  const labelled = p.rows.some((r) => r.label !== undefined);
  // a part with n > 1 is drawn n times; braces count the parts as drawn
  const drawn = p.rows.map((r) => r.parts.flatMap((part) => Array.from({ length: part.n }, () => part)).slice(0, 24));
  const sums = drawn.map((parts) => parts.reduce((s, x) => s + x.size, 0));
  const most = Math.max(...sums);
  const { ref, fit: measured } = useTapeFit(drawn, locale, [p, locale]);
  return (
    <div ref={ref} className={`fig-tape ${labelled ? 'labelled' : ''}`}>
      {p.rows.map((r, ri) => {
        const width = p.stretch ? 100 : (100 * sums[ri]) / most;
        const before = (i: number) => drawn[ri].slice(0, i).reduce((s, x) => s + x.size, 0) / sums[ri];
        // text that does not fit its part even in small type goes above the bar, staggered so labels do not collide
        const fit = measured?.parts[ri] ?? drawn[ri].map((part): TapeFit => {
          const len = figureText(part.text, locale).length;
          const px = (width * part.size * 3) / sums[ri]; // first guess: about 3 px per percent on a phone
          return len === 0 || len * 8 + 10 <= px ? 'in' : len * 6.6 + 4 <= px ? 'narrow' : 'out';
        });
        // px per percent of this row's track
        const perPct = measured?.pxPerPct[ri] || 3 * (width / 100);
        const outs: { i: number; at: number; level: number }[] = [];
        const ends = [-Infinity, -Infinity, -Infinity];
        drawn[ri].forEach((part, i) => {
          if (fit[i] !== 'out') return;
          const at = 100 * (before(i) + part.size / sums[ri] / 2);
          const half = (figureText(part.text, locale).length * 7 + 8) / 2 / perPct; // in percent of the track
          const level = [0, 1, 2].find((l) => at - half > ends[l]) ?? 2;
          ends[level] = at + half;
          outs.push({ i, at, level });
        });
        const outH = outs.length ? (Math.max(...outs.map((o) => o.level)) + 1) * 18 + 6 : 0;
        // brace labels sit centred under their brace: when two would touch, the second drops a line
        const braceSpan = (b: { from: number; to: number; label: FigureLabel }) => {
          const mid = 50 * (before(b.from) + before(b.to + 1));
          // a formula counts as about as wide as three digits (2/3 stacked)
          const half = (figureText(b.label, locale).replace(/\$[^$]*\$/g, 'xxx').length * 7.6 + 12) / 2 / perPct;
          return [mid - half, mid + half];
        };
        // and stays inside the track: a label wider than its brace at the edge moves inwards
        const braceShift = r.braces.map((b) => {
          const [l, rt] = braceSpan(b);
          return l < 0 ? -l * perPct : rt > 100 ? (100 - rt) * perPct : 0;
        });
        // of two labels that would overlap, one goes a line lower on a thin line up to its brace: the one whose
        // line does not run through the other word
        const spans = r.braces.map((b, bi) => braceSpan(b).map((v) => v + braceShift[bi] / perPct));
        const tips = r.braces.map((b) => 50 * (before(b.from) + before(b.to + 1)));
        const braceDrop = r.braces.map(() => false);
        for (let bi = 1; bi < r.braces.length; bi++) {
          const a = bi - 1;
          if (braceDrop[a] || !(spans[a][1] > spans[bi][0] && spans[bi][1] > spans[a][0])) continue;
          const crossB = spans[a][0] < tips[bi] && tips[bi] < spans[a][1];
          const crossA = spans[bi][0] < tips[a] && tips[a] < spans[bi][1];
          if (crossB && !crossA && !(a > 0 && braceDrop[a - 1])) braceDrop[a] = true;
          else braceDrop[bi] = true;
        }
        return (
          <div className="tape-row" key={ri}>
            {labelled && <span className="tape-label"><Rich v={r.label} locale={locale} /></span>}
            <div className="tape-track" style={{ width: `${width}%` }}>
              {outs.length > 0 && (
                <div className="tape-outs" style={{ height: outH }}>
                  {outs.map((o) => (
                    <span key={o.i} className={`tape-out ${tc(drawn[ri][o.i].tone, ri)}`} style={{ left: `${o.at}%` }}>
                      {inline(figureText(drawn[ri][o.i].text, locale), `to${ri}-${o.i}`)}
                      <i style={{ height: 4 + o.level * 18 }} />
                    </span>
                  ))}
                </div>
              )}
              <div className={`tape-bar ${drawn[ri].length > 12 ? 'dense' : ''}`}>
                {drawn[ri].map((part, i) => {
                  const text = figureText(part.text, locale);
                  return (
                    <span key={i} className={`tape-part ${tc(part.tone, ri)} ${text === '?' ? 'unknown' : ''} ${fit[i] === 'narrow' ? 'narrow' : ''}`} style={{ flexGrow: part.size, animationDelay: `${(ri * drawn[ri].length + i) * 45}ms` }}>
                      {text && fit[i] !== 'out' && inline(text, `t${ri}-${i}`)}
                    </span>
                  );
                })}
              </div>
              {r.braces.length > 0 && (
                <div className={`tape-braces ${braceDrop.some(Boolean) ? 'two-lines' : ''}`}>
                  {r.braces.map((b, bi) => (
                    <div key={bi} className={`tape-total tape-brace ${braceDrop[bi] ? 'drop' : ''}`} style={{ left: `${100 * before(b.from)}%`, width: `${100 * (before(b.to + 1) - before(b.from))}%` }}>
                      <span style={braceShift[bi] ? ({ '--dx': `${Math.round(braceShift[bi])}px` } as CSSProperties) : undefined}><Rich v={b.label} locale={locale} /></span>
                    </div>
                  ))}
                </div>
              )}
              {r.total !== undefined && <div className="tape-total"><span><Rich v={r.total} locale={locale} /></span></div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DotsScene({ p, locale }: SceneProps<'dots'>) {
  if (p.groups) {
    // all groups share one dot size, so 20 never looks bigger than 30
    const many = p.groups.some((g) => g.n > 20);
    return (
      <div className="fig-dots groups">
        {p.groups.map((g, gi) => {
          const cols = g.n <= 5 ? Math.max(1, g.n) : g.n <= 20 ? 5 : 10;
          return (
            <div key={gi} className={`dots-group ${tc(g.tone, gi)}`}>
              <div className={`dots-grid ${g.icon ? 'emoji' : ''} ${many ? 'many' : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
                {Array.from({ length: g.n }, (_u, i) => <i key={i} style={{ animationDelay: `${Math.min(700, (gi * 6 + i) * 22)}ms` }}>{g.icon}</i>)}
              </div>
              {g.label !== undefined && <span className="dots-label"><Rich v={g.label} locale={locale} /></span>}
            </div>
          );
        })}
        {p.caption !== undefined && <span className="dots-label fig-caption dots-groups-caption"><Rich v={p.caption} locale={locale} /></span>}
      </div>
    );
  }
  const rows = p.rows ?? 1;
  const cols = p.cols ?? 1;
  const icon = p.icon ?? null;
  return (
    <div className="fig-dots array">
      <div className={`dots-grid ${p.shape} ${icon ? 'emoji' : ''} ${cols > 8 ? 'tight' : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, ${cols > 8 ? 24 : 30}px))` }}>
        {Array.from({ length: rows * cols }, (_u, i) => <i key={i} className={p.marked === undefined || i < p.marked ? 'on' : 'off'} style={{ animationDelay: `${Math.min(700, i * 9)}ms` }}>{icon}</i>)}
      </div>
      {p.caption !== undefined && <span className="dots-label"><Rich v={p.caption} locale={locale} /></span>}
    </div>
  );
}

function TableScene({ p, locale }: SceneProps<'table'>) {
  const on = (r: number, c: number) => p.markedRows.includes(r) || p.markedCols.includes(c) || p.marked.some(([mr, mc]) => mr === r && mc === c);
  const struck = (r: number, c: number) => p.struck.some(([sr, sc]) => sr === r && sc === c);
  const cols = p.head?.length ?? p.rows[0]?.length ?? 0;
  return (
    <div className="fig-table-wrap">
      <table className={`fig-table ${cols > 7 ? 'wide wider' : cols > 6 ? 'wide' : ''}`}>
        {p.head && (
          <thead>
            <tr>{p.head.map((h, i) => <th key={i} className={p.markedCols.includes(i) ? 'on' : undefined}><Rich v={h} locale={locale} k={`h${i}`} /></th>)}</tr>
          </thead>
        )}
        <tbody>
          {p.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => {
                const Tag = p.rowHead && ci === 0 ? 'th' : 'td';
                return <Tag key={ci} className={[on(ri, ci) ? 'on' : '', struck(ri, ci) ? 'struck' : ''].join(' ').trim() || undefined}><Rich v={cell} locale={locale} k={`c${ri}-${ci}`} /></Tag>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CellsScene({ p, locale }: SceneProps<'cells'>) {
  const start = typeof p.index === 'number' ? p.index : 0;
  const pointer = (i: number) => p.pointers.filter((q) => q.at === i);
  if (p.layout === 'stack') {
    return (
      <div className="fig-cells as-stack">
        <div className="cells-stack">
          {p.items.map((it, i) => (
            <div key={i} className="cell-line">
              <span className={`cell ${p.marked.includes(i) ? 'on' : ''} ${p.dim.includes(i) ? 'dim' : ''}`} style={{ animationDelay: `${i * 60}ms` }}><Rich v={it} locale={locale} k={`s${i}`} /></span>
              {pointer(i).map((q, qi) => <span key={qi} className="cell-ptr side">← <Rich v={q.label} locale={locale} /></span>)}
            </div>
          ))}
        </div>
        {p.caption !== undefined && <span className="dots-label"><Rich v={p.caption} locale={locale} /></span>}
      </div>
    );
  }
  // a word needs a box as wide as itself, or it breaks in the middle (»feuer-t«)
  const words = p.items.some((it) => typeof it === 'string' && !it.includes('$') && it.split(/\s/).some((w) => w.length > 4));
  return (
    <div className="fig-cells as-row">
      <div className={`cells-row ${p.items.length > 8 ? 'tight' : words ? 'words' : ''}`}>
        {p.items.map((it, i) => (
          <div key={i} className="cell-col">
            {p.pointers.length > 0 && <span className="cell-ptr">{pointer(i).map((q, qi) => <Fragment key={qi}><span className="ptr-text"><Rich v={q.label} locale={locale} /></span><b aria-hidden="true">▾</b></Fragment>)}</span>}
            <span className={`cell ${p.marked.includes(i) ? 'on' : ''} ${p.dim.includes(i) ? 'dim' : ''}`} style={{ animationDelay: `${i * 35}ms` }}><Rich v={it} locale={locale} k={`r${i}`} /></span>
            {p.index !== false && <span className="cell-idx">{start + i}</span>}
          </div>
        ))}
      </div>
      {p.caption !== undefined && <span className="dots-label"><Rich v={p.caption} locale={locale} /></span>}
    </div>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[30, 30]],
  2: [[18, 18], [42, 42]],
  3: [[17, 17], [30, 30], [43, 43]],
  4: [[18, 18], [42, 18], [18, 42], [42, 42]],
  5: [[17, 17], [43, 17], [30, 30], [17, 43], [43, 43]],
  6: [[18, 16], [42, 16], [18, 30], [42, 30], [18, 44], [42, 44]],
};

function Caption({ v, locale }: { v: FigureLabel | undefined; locale: string }) {
  return v === undefined ? null : <span className="dots-label"><Rich v={v} locale={locale} /></span>;
}

function DiceScene({ p, locale }: SceneProps<'dice'>) {
  return (
    <div className="fig-chance">
      <div className={`chance-row ${tc(p.tone, 0)}`}>
        {p.values.map((v, i) => (
          <svg key={i} className="die" viewBox="0 0 60 60" style={{ animationDelay: `${i * 80}ms` }}>
            <rect x="3" y="3" width="54" height="54" rx="13" />
            {PIPS[v].map(([x, y], k) => <circle key={k} cx={x} cy={y} r="5.2" />)}
          </svg>
        ))}
      </div>
      <Caption v={p.caption} locale={locale} />
    </div>
  );
}

function CoinsScene({ p, locale }: SceneProps<'coins'>) {
  return (
    <div className="fig-chance">
      <div className="chance-row">{p.faces.map((f, i) => <span key={i} className="coin" style={{ animationDelay: `${i * 60}ms` }}>{f}</span>)}</div>
      <Caption v={p.caption} locale={locale} />
    </div>
  );
}

function CardsScene({ p, locale }: SceneProps<'cards'>) {
  return (
    <div className="fig-chance">
      <div className="chance-row">
        {p.cards.map((c, i) => {
          const hidden = c === '?';
          const suit = /[♠♥♦♣]/.exec(c)?.[0];
          const rank = c.replace(/[♠♥♦♣]/, '');
          return (
            <span key={i} className={`pcard ${hidden ? 'back' : ''} ${suit === '♥' || suit === '♦' ? 'red' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
              {hidden ? '?' : <><b>{rank}</b>{suit && <i>{suit}</i>}</>}
            </span>
          );
        })}
      </div>
      <Caption v={p.caption} locale={locale} />
    </div>
  );
}

const KEYWORDS = new Set(['def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'import', 'from', 'class', 'function', 'const', 'let', 'var', 'true', 'false', 'True', 'False', 'None', 'null', 'print', 'break', 'continue', 'do', 'end', 'then', 'repeat', 'until', 'SELECT', 'FROM', 'WHERE', 'JOIN', 'ON', 'GROUP', 'BY', 'ORDER', 'INSERT', 'UPDATE', 'DELETE', 'AND', 'OR', 'int', 'void', 'new', 'try', 'except', 'catch', 'lambda', 'with', 'as']);

/** Just enough colour to read code at a glance: comments, strings, numbers and keywords. */
function codeLine(line: string, lang: string | undefined, key: number): ReactNode[] {
  const comment = lang === 'sql' ? '--' : ['js', 'ts', 'c', 'java', 'cpp', 'go', 'rust'].includes(lang ?? '') ? '//' : '#';
  const re = new RegExp(`(${comment.replace(/[/#-]/g, '\\$&')}.*$)|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_]\\w*)`, 'g');
  const out: ReactNode[] = [];
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : KEYWORDS.has(m[4]) ? 'k' : '';
    out.push(cls ? <span key={`${key}-${m.index}`} className={`tok-${cls}`}>{m[0]}</span> : m[0]);
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

function CodeScene({ p }: SceneProps<'code'>) {
  const lines = p.code.replace(/\n+$/, '').split('\n');
  return (
    <pre className="fig-code-block" style={{ '--cols': Math.max(24, ...lines.map((l) => l.length)) } as CSSProperties}>
      {lines.map((l, i) => (
        <span key={i} className={`code-line ${p.marked.includes(i + 1) ? 'on' : ''}`}>
          <span className="ln">{i + 1}</span>
          <code>{codeLine(l, p.lang, i)}{'\n'}</code>
        </span>
      ))}
    </pre>
  );
}

function IconsScene({ p, locale }: SceneProps<'icons'>) {
  return (
    <div className="fig-icons" data-n={Math.min(5, p.items.length)}>
      {p.items.map((it, i) => (
        <Fragment key={i}>
          {i > 0 && p.sep && <span className="icons-sep">{p.sep}</span>}
          <div className={`icons-item ${it.dim ? 'dim' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
            {it.n === 0 ? (
              <span className="icons-row"><i className="icons-empty" /></span>
            ) : (
              <span className={`icons-row ${it.n > 6 ? 'many' : it.n > 2 ? 'some' : ''}`}>{Array.from({ length: it.n }, (_u, k) => <i key={k}>{it.icon}</i>)}</span>
            )}
            {it.label !== undefined && <strong><Rich v={it.label} locale={locale} k={`il${i}`} /></strong>}
            {it.sub !== undefined && <small><Rich v={it.sub} locale={locale} k={`is${i}`} /></small>}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Written addition or subtraction: digits in columns, carries on top, the result under a line. */
function ColumnScene({ p, locale }: SceneProps<'column'>) {
  const rows = p.rows.map((r) => columnDigits(r, locale));
  const result = p.result !== undefined ? columnDigits(p.result, locale) : undefined;
  const width = Math.max(...rows.map((r) => r.length), result?.length ?? 0, p.carry?.length ?? 0, p.places?.length ?? 0);
  // right-aligned: cell i (from the left) of a row of `width` columns
  const at = (s: string, i: number) => s[s.length - width + i] ?? '';
  const cols = Array.from({ length: width }, (_u, i) => i);
  const on = (i: number) => p.marked.includes(width - 1 - i);
  // the decimal comma gets a narrow column of its own (Komma unter Komma)
  const sepCol = (i: number) => [...rows, result ?? ''].some((s) => /[.,]/.test(at(s, i))) && [...rows, result ?? ''].every((s) => /^[.,\s]?$/.test(at(s, i)));
  const firstDigit = result !== undefined ? result.search(/\S/) + width - result.length : width;
  const digit = (ch: string, key: string, cls = '') => (
    <span key={key} className={`col-cell ${cls}`}>{ch === '?' ? <i className="col-q" /> : ch.trim()}</span>
  );
  return (
    <div className={`fig-column ${width > 7 ? 'dense' : ''}`} style={{ gridTemplateColumns: `auto ${cols.map((i) => (sepCol(i) ? 'calc(var(--col-w) * 0.45)' : 'var(--col-w)')).join(' ')}` }}>
      {p.places && (
        <>
          <span />
          {cols.map((i) => {
            const v = p.places![p.places!.length - width + i];
            return <span key={`p${i}`} className={`col-cell col-place ${on(i) ? 'on' : ''}`}>{v !== undefined ? figureText(v, locale) : ''}</span>;
          })}
        </>
      )}
      {p.carry && (
        <>
          <span />
          {cols.map((i) => <span key={`c${i}`} className={`col-cell col-carry t-b ${on(i) ? 'on' : ''}`}>{at(p.carry!, i).replace('·', '').trim()}</span>)}
        </>
      )}
      {rows.map((r, ri) => (
        <Fragment key={ri}>
          <span className="col-op">{ri === rows.length - 1 ? p.op : ''}</span>
          {cols.map((i) => digit(at(r, i), `r${ri}-${i}`, on(i) ? 'on' : ''))}
        </Fragment>
      ))}
      <span className="col-rule" />
      {result !== undefined && (
        <>
          <span />
          {cols.map((i) => digit(at(result, i), `s${i}`, `${on(i) ? 'on' : ''} ${p.dropped && i >= firstDigit && i < firstDigit + p.dropped ? 'col-drop' : ''}`))}
        </>
      )}
      {p.caption !== undefined && <span className="col-caption fig-cap"><Rich v={p.caption} locale={locale} k="cc" /></span>}
    </div>
  );
}

function BarsScene({ p, locale }: SceneProps<'bars'>) {
  // negative values grow to the left of a zero line; without them the bars start at the left edge as before
  const values = p.items.map(barTotal);
  // a cut-off axis (`start`) lets the bars begin there; the axis row below says so
  const lo = p.start ?? Math.min(0, ...values);
  const hi = p.max ?? Math.max(0, ...values);
  const range = hi - lo || 1e-9;
  // bars grow from the zero line, or from the axis start when the axis is cut off above zero
  const base = Math.max(lo, 0);
  const zero = (100 * (base - lo)) / range;
  // stacked bars: one legend entry per part name, in the order they first appear
  const legend: { label: FigureLabel; tone: string }[] = [];
  p.items.forEach((it) => it.parts?.forEach((q, k) => {
    const tone = tc(q.tone, k + 1);
    if (q.label !== undefined && !legend.some((e) => figureText(e.label, locale) === figureText(q.label, locale))) legend.push({ label: q.label, tone });
  }));
  return (
    <div className={`fig-bars ${p.values ? '' : 'no-values'}`}>
      {p.items.map((it, i) => {
        const v = values[i];
        return (
          <div key={i} className={`bar-row ${tc(it.tone, 0)}`}>
            <span className="bar-label"><Rich v={it.label} locale={locale} k={`bl${i}`} /></span>
            <span className={`bar-track ${lo < 0 ? 'signed' : ''}`}>
              {it.parts?.length ? (
                <span className="bar-stack" style={{ marginLeft: `${zero}%`, width: `${Math.max(1.5, Math.min(100, (100 * (v - base)) / range))}%`, animationDelay: `${i * 70}ms` }}>
                  {it.parts.map((q, k) => <i key={k} className={tc(q.tone, k + 1)} style={{ flexGrow: q.value }} title={q.label !== undefined ? figureText(q.label, locale) : undefined} />)}
                </span>
              ) : (
                <i style={{ marginLeft: `${v < base ? zero + (100 * (v - base)) / range : zero}%`, width: `${Math.max(1.5, Math.min(100, (100 * Math.abs(v - base)) / range))}%`, transformOrigin: v < base ? 'right' : 'left', animationDelay: `${i * 70}ms` }} />
              )}
              {lo < 0 && <b className="bar-zero" style={{ left: `${zero}%` }} />}
            </span>
            {p.values && <span className="bar-val">{it.text !== undefined ? <Rich v={it.text} locale={locale} k={`bv${i}`} /> : `${printed(formatNumber(v, locale))}${p.unit ? ` ${p.unit}` : ''}`}</span>}
          </div>
        );
      })}
      {p.start !== undefined && (
        <div className="bar-row bar-axis">
          <span className="bar-label" />
          <span className="bar-track">
            <em>{formatNumber(lo, locale)}{p.unit ? ` ${p.unit}` : ''}</em>
            <em>{formatNumber(hi, locale)}{p.unit ? ` ${p.unit}` : ''}</em>
          </span>
          {p.values && <span className="bar-val" />}
        </div>
      )}
      {legend.length > 0 && (
        <div className="bar-legend">
          {legend.map((e, k) => <span key={k} className={e.tone}><i />{figureText(e.label, locale)}</span>)}
        </div>
      )}
    </div>
  );
}

function FormulaScene({ p, locale }: SceneProps<'formula'>) {
  return (
    <div className="fig-formula">
      <DisplayMath tex={p.tex} className="formula-tex" />
      {p.note !== undefined && <p className="formula-note"><Rich v={p.note} locale={locale} /></p>}
    </div>
  );
}

const WHO: Record<string, [string, string]> = { user: ['Du', 'You'], ai: ['KI', 'AI'], system: ['System', 'System'], tool: ['Werkzeug', 'Tool'] };

function ChatScene({ p, locale }: SceneProps<'chat'>) {
  return (
    <div className="fig-chat-list">
      {p.messages.map((m, i) => (
        <div key={i} className={`chat-msg ${m.who}`} style={{ animationDelay: `${i * 140}ms` }}>
          <span className="chat-who">{m.name !== undefined ? figureText(m.name, locale) : WHO[m.who][locale.startsWith('de') ? 0 : 1]}</span>
          <span className="chat-text">{inline(m.text, `m${i}`)}</span>
        </div>
      ))}
    </div>
  );
}

function scene(p: FigureParams, locale: string): ReactNode {
  switch (p.scene) {
    case 'tape': return <TapeScene p={p} locale={locale} />;
    case 'dots': return <DotsScene p={p} locale={locale} />;
    case 'pie': return <PieScene p={p} locale={locale} />;
    case 'shapes': return <ShapesScene p={p} locale={locale} />;
    case 'table': return <TableScene p={p} locale={locale} />;
    case 'cells': return <CellsScene p={p} locale={locale} />;
    case 'nodes': return <NodesScene p={p} locale={locale} />;
    case 'dice': return <DiceScene p={p} locale={locale} />;
    case 'coins': return <CoinsScene p={p} locale={locale} />;
    case 'urn': return <UrnScene p={p} locale={locale} />;
    case 'cards': return <CardsScene p={p} locale={locale} />;
    case 'scale': return <ScaleScene p={p} locale={locale} />;
    case 'forces': return <ForcesScene p={p} locale={locale} />;
    case 'circuit': return <CircuitScene p={p} locale={locale} />;
    case 'atom': return <AtomScene p={p} locale={locale} />;
    case 'molecule': return <MoleculeScene p={p} locale={locale} />;
    case 'beaker': return <BeakerScene p={p} locale={locale} />;
    case 'plot': return <PlotScene p={p} locale={locale} />;
    case 'code': return <CodeScene p={p} locale={locale} />;
    case 'icons': return <IconsScene p={p} locale={locale} />;
    case 'bars': return <BarsScene p={p} locale={locale} />;
    case 'formula': return <FormulaScene p={p} locale={locale} />;
    case 'net': return <NetScene p={p} locale={locale} />;
    case 'chat': return <ChatScene p={p} locale={locale} />;
    case 'venn': return <VennScene p={p} locale={locale} />;
    case 'fractions': return <FractionsScene p={p} locale={locale} />;
    case 'area': return <AreaScene p={p} locale={locale} />;
    case 'blocks': return <BlocksScene p={p} locale={locale} />;
    case 'angles': return <AnglesScene p={p} locale={locale} />;
    case 'lever': return <LeverScene p={p} locale={locale} />;
    case 'clock': return <ClockScene p={p} locale={locale} />;
    case 'column': return <ColumnScene p={p} locale={locale} />;
    case 'cell': return <CellScene p={p} locale={locale} />;
    case 'gates': return <GatesScene p={p} locale={locale} />;
    case 'opamp': return <OpampScene p={p} locale={locale} />;
    case 'transistor': return <TransistorScene p={p} locale={locale} />;
    case 'pendulum': return <PendulumScene p={p} locale={locale} />;
    case 'orbit': return <OrbitScene p={p} locale={locale} />;
    case 'lens': return <LensScene p={p} locale={locale} />;
    case 'ray': return <RayScene p={p} locale={locale} />;
    case 'motion': return <MotionScene p={p} locale={locale} />;
  }
}

const CAPTION_BELOW = new Set<FigureScene>(['tape', 'nodes', 'scale', 'code', 'table', 'plot', 'bars']);

export function FigureView({ params, locale }: WidgetViewProps<FigureParams, unknown>) {
  return (
    <div className={`fig scene-${params.scene}`} aria-hidden="true">
      {scene(params, locale)}
      {/* scenes that draw no caption of their own get it here, under the picture */}
      {CAPTION_BELOW.has(params.scene) && 'caption' in params && params.caption !== undefined && <span className="dots-label fig-caption"><Rich v={params.caption} locale={locale} /></span>}
    </div>
  );
}
