import { boundaryScore, boundaryWidget, traceWires, wireLabel, wirePorts, wiresWidget, type BoundaryParams, type BoundaryState, type WiresParams, type WiresState } from '@lumen/engine';
import { GameLine, press } from './arcade.tsx';
import { tr, type WidgetViewProps } from './types.ts';

export function WiresView({ params: p, state, locale, readOnly, dispatch }: WidgetViewProps<WiresParams, WiresState>) {
  const { connected, blocked, solution } = traceWires(state, p);
  const cols = p.map[0].length;
  const w = 48 * cols + 84;
  const h = 48 * p.map.length + 62;
  const from = p.source * 48 - 12;
  const to = p.lamp * 48 - 12;
  const bottom = h - 24;
  const dx = [24, 0, -24, 0];
  const dy = [0, 24, 0, -24];
  const status = solution ? tr(locale, 'Kreis geschlossen, die Lampe leuchtet!', 'Circuit closed, the lamp is on!')
    : blocked ? tr(locale, 'Eine Diode sperrt den Weg.', 'A diode is blocking the path.')
      : tr(locale, 'Kreis offen. Folge der Spur ab Plus.', 'Open circuit. Follow the path from positive.');
  return (
    <div className="g-wires" role="group" aria-label={wiresWidget.describe(state, p, locale)}>
      <div className="svg-wrap">
        <svg className="board night" viewBox={`0 0 ${w} ${h}`} data-lit={!!solution}>
          <g aria-hidden="true">
            <path className="wire-path linked" d={`M42 ${from} H21 V${bottom} H${w / 2 - 5}`} />
            <path className="wire-path" d={`M${w - 42} ${to} H${w - 21} V${bottom} H${w / 2 + 5}`} />
            <g transform={`translate(${w / 2} ${bottom})`}>
              <path className="wire-path linked" d="M-5 -14 V14 M5 -7 V7" />
              <text x="-20" y="-6">+</text><text x="20" y="-6">−</text>
            </g>
            <g transform={`translate(${w - 21} ${to})`}>
              <circle className="bulb" r="13" />
              <path className="filament" d="M-8 -8 L8 8 M8 -8 L-8 8" />
            </g>
          </g>
          {state.rows.flatMap((r, row) => [...r].map((ch, col) => {
            const index = row * cols + col;
            const transform = `translate(${66 + 48 * col} ${36 + 48 * row})`;
            if (ch === '.') return <circle key={index} transform={transform} className="dot" r="2" />;
            const [a, b] = wirePorts(ch);
            const diode = '→↓←↑'.includes(ch);
            const turn = () => !readOnly && dispatch({ type: 'turn', row, col });
            const label = tr(locale, `Zeile ${row + 1}, Spalte ${col + 1}`, `Row ${row + 1}, column ${col + 1}`);
            return (
              <g key={index} transform={transform} role="button" aria-disabled={readOnly} aria-label={`${label}, ${wireLabel(ch, locale)}`}
                tabIndex={readOnly ? undefined : 0} onClick={turn} onKeyDown={press(turn)} className={`wire-tile ${connected.has(index) ? 'linked' : ''} ${readOnly ? '' : 'can'}`}>
                <rect x="-22.5" y="-22.5" width="45" height="45" rx="8" />
                <path className="wire-path" d={`M${dx[a]} ${dy[a]} L0 0 L${dx[b]} ${dy[b]}`} />
                {diode && <path transform={`rotate(${90 * b})`} className="diode" d="M-8 -10 L8 0 L-8 10 Z M9 -10 V10" />}
              </g>
            );
          }))}
        </svg>
      </div>
      <GameLine icon={solution ? 'bulb' : 'bolt'} tone={solution ? 'won' : undefined}>
        {status}
      </GameLine>
    </div>
  );
}

export function BoundaryView({ params: p, state: s, locale, readOnly, dispatch }: WidgetViewProps<BoundaryParams, BoundaryState>) {
  const { hits, errors, won } = boundaryScore(s, p);
  const X = (x: number) => 30 + x * 26;
  const Y = (y: number) => 196 - y * 22;
  const left = Y(s.left);
  const right = Y(s.right);
  return (
    <div className="g-boundary" role="group" aria-label={boundaryWidget.describe(s, p, locale)}>
      <div className="svg-wrap">
        <svg className="board night" viewBox="0 0 320 216" aria-hidden="true">
          <path fill="#21355a" d={`M30 20 H290 V${right} L30 ${left} Z`} />
          <path fill="#392754" d={`M30 ${left} L290 ${right} V196 H30 Z`} />
          {Array.from({ length: 11 }, (_, i) => <path key={i} className="gridline" d={`M${X(i)} 20 V196`} />)}
          {Array.from({ length: 9 }, (_, i) => <g key={i}>
            <path className="gridline" d={`M30 ${Y(i)} H290`} />
            <text x="14" y={Y(i) + 4}>{i}</text>
            <text x="306" y={Y(i) + 4}>{i}</text>
          </g>)}
          <path className="boundary-line" d={`M30 ${left} L290 ${right}`} />
          <circle cx="30" cy={left} r="5" fill="#fff" /><circle cx="290" cy={right} r="5" fill="#fff" />
          {[...p.triangles, ...p.circles].map(([x, y], i) => (
            <g key={i} transform={`translate(${X(x)} ${Y(y)})`}>
              {!hits[i] && <circle r="10" className="miss" />}
              {i < p.triangles.length ? <path className="pt" d="M0 -8 L7 5 H-7 Z" fill="#65e3ff" /> : <circle className="pt" r="6.5" fill="#f3a5ff" />}
            </g>
          ))}
        </svg>
      </div>
      <div className="boundary-labels">
        <span>{tr(locale, '▲ auf oder über der Linie', '▲ on or above the line')}</span>
        <span>{tr(locale, '● darunter', '● below')}</span>
      </div>
      <div className="boundary-controls">
        {(['left', 'right'] as const).map((side) => {
          if (p.flat && side === 'right') return null;
          const name = p.flat ? tr(locale, 'Schwelle', 'Threshold') : side === 'left' ? tr(locale, 'Links', 'Left') : tr(locale, 'Rechts', 'Right');
          return (
            <label key={side}>{name} <b className="tnum">{s[side]}</b>
              <input aria-label={name} type="range" min="0" max="8" value={s[side]} disabled={readOnly} onChange={(e) => dispatch({ type: 'set', side, value: Number(e.target.value) })} />
            </label>
          );
        })}
      </div>
      <GameLine icon={won ? 'check' : undefined} tone={won ? 'won' : undefined}>
        {tr(locale, `${hits.length - errors} von ${hits.length} richtig · Ziel ≥ ${hits.length - p.errors}`, `${hits.length - errors} of ${hits.length} correct · Goal ≥ ${hits.length - p.errors}`)}
      </GameLine>
    </div>
  );
}
