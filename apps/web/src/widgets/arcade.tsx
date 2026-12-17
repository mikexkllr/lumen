/** Parts the games share: the status line and the tries that are left. */
import type { ReactNode } from 'react';
import { Icon } from '../components/ui.tsx';
import { tr } from './types.ts';

/** One quiet line under a game: what is going on, and at most one small button. */
export function GameLine({ tone, icon, children, action }: { tone?: 'won' | 'lost'; icon?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`game-line ${tone ?? ''}`} role="status" aria-live="polite">
      {icon && <Icon name={icon} size={16} />}
      <span>{children}</span>
      {action}
    </div>
  );
}

/** Tries as dots: used ones are empty. */
export function Tries({ total, used, locale }: { total: number; used: number; locale: string }) {
  const left = Math.max(0, total - used);
  return (
    <span className="tries" role="img" aria-label={tr(locale, `noch ${left} von ${total}`, `${left} of ${total} left`)}>
      {total <= 12 ? Array.from({ length: total }, (_v, i) => <i key={i} className={i < left ? 'on' : ''} />) : <b className="tnum">{left}</b>}
    </span>
  );
}

/** Small round button for undo and restart inside a game. */
export function MiniButton({ icon, label, onClick, disabled }: { icon: string; label: string; onClick(): void; disabled?: boolean }) {
  return (
    <button type="button" className="mini-btn" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon name={icon} size={16} />
    </button>
  );
}

/** Pointer position in the coordinates of an SVG's viewBox. */
export function svgPoint(e: React.PointerEvent | React.MouseEvent, svg: SVGSVGElement, w: number, h: number): { x: number; y: number } {
  const r = svg.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h };
}

/** Enter and space press an SVG element like a button. */
export const press = (f: () => void) => (e: React.KeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  f();
};
