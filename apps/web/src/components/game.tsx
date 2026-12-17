/** What makes a lesson a game: hearts, stars, a start screen and a second chance when the hearts are gone. */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import type { Step } from '@lumen/engine';
import { Markdown } from '../lib/markdown.tsx';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play } from '../lib/sound.ts';
import { useApp } from '../lib/store.tsx';
import { Visual } from '../widgets/index.tsx';
import { Lux } from './Lux.tsx';
import { EASE, Footer, Stage } from './stage.tsx';
import { Icon, Sheet } from './ui.tsx';

export const HEARTS = 3;

function Heart({ full }: { full: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={`heart ${full ? 'full' : ''}`}>
      <path d="M12 20.6s-7.6-4.6-9.2-9.4C1.6 7.6 4 4.7 7 4.7c2.1 0 3.8 1.2 5 3 1.2-1.800 2.900-3 5-3 3 0 5.400 2.900 4.200 6.500-1.600 4.800-9.200 9.400-9.200 9.400z" />
    </svg>
  );
}

/** The hearts left in this round of play. */
export function Hearts({ left }: { left: number }) {
  const { t } = useApp();
  return (
    <span className="hearts" role="img" aria-label={t('game.hearts', { n: left })}>
      {Array.from({ length: HEARTS }, (_, i) => (
        <motion.span key={i} animate={i < left ? { scale: 1 } : { scale: [1.35, 0.9] }} transition={{ duration: 0.35 }}><Heart full={i < left} /></motion.span>
      ))}
    </span>
  );
}

/** One to three stars; `show` lets them pop in one after the other. */
export function Stars({ n, size = 16, show = false }: { n: number; size?: number; show?: boolean }) {
  const { t, settings } = useApp();
  const reduce = prefersReducedMotion(settings);
  useEffect(() => {
    if (!show || reduce) return;
    const ids = Array.from({ length: n }, (_, i) => setTimeout(() => play(settings.sound, 'correct', i), 500 + i * 320));
    return () => ids.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <span className={`stars ${show ? 'show' : ''}`} role="img" aria-label={t('game.stars', { n })}>
      {[0, 1, 2].map((i) => (
        <motion.svg key={i} viewBox="0 0 24 24" width={show && i === 1 ? size * 1.28 : size} height={show && i === 1 ? size * 1.28 : size} className={i < n ? 'on' : ''} aria-hidden="true" {...(show && !reduce && i < n ? { initial: { scale: 0, rotate: -60 }, animate: { scale: [0, 1.35, 1], rotate: 0 }, transition: { delay: 0.45 + i * 0.32, duration: 0.5, ease: EASE } } : {})}>
          <path d="M12 2.6l2.900 5.900 6.500.950-4.7 4.600 1.100 6.450L12 17.450 6.200 20.500l1.100-6.450-4.7-4.600 6.500-.950z" />
        </motion.svg>
      ))}
    </span>
  );
}

/** The first screen of a game: what it is about, the one rule, how many rounds. */
export function GameStart({ step, rounds, best, peek, onStart }: { step: Extract<Step, { kind: 'explain' }>; rounds: number; best: number; peek?: { widget: string; params: Record<string, unknown> }; onStart(): void }) {
  const { t, settings } = useApp();
  const reduce = prefersReducedMotion(settings);
  // without a picture of its own the game shows the board of its first round
  const visual = step.visual ?? peek;
  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay, ease: EASE } });
  return (
    <>
      <Stage reduce={reduce}>
        <header className="game-start">
          <motion.p className="game-chip" {...rise(0)}><Icon name="game" size={15} /> {t('game.chip')} · {t('game.rounds', { n: rounds })}</motion.p>
          <motion.h1 className="game-title" {...(reduce ? {} : { initial: { opacity: 0, scale: 0.8 }, animate: { opacity: 1, scale: 1 }, transition: { type: 'spring', stiffness: 300, damping: 18, delay: 0.05 } })}>{step.title}</motion.h1>
          {best > 0 && <motion.p className="game-best" {...rise(0.1)}>{t('game.best')} <Stars n={best} size={18} /></motion.p>}
        </header>
        {visual && (
          <motion.div className="game-board-peek" inert {...rise(0.12)}>
            <Visual widget={visual.widget} params={visual.params} locale={settings.locale} />
          </motion.div>
        )}
        <motion.div className="game-rule" {...rise(0.2)}>
          <Lux mood="wave" size={56} still={reduce} />
          <Markdown text={step.body} className="ls-bubble" />
        </motion.div>
      </Stage>
      <Footer state="idle" onEnter={onStart}>
        <div className="foot-actions">
          <button type="button" className="btn grow primary" autoFocus onClick={onStart}><Icon name="play" size={17} /> {t('game.start')}</button>
        </div>
      </Footer>
    </>
  );
}

/** All hearts gone: go on with new ones, or start over for the stars. Nobody is sent away. */
export function HeartsEmpty({ open, onContinue, onRestart }: { open: boolean; onContinue(): void; onRestart(): void }) {
  const { t, settings } = useApp();
  return (
    <AnimatePresence>
      {open && (
        <Sheet label={t('game.emptyTitle')} onClose={onContinue}>
          <div className="hearts-empty">
            <Lux mood="love" size={96} still={prefersReducedMotion(settings)} />
            <p>{t('game.emptyBody')}</p>
            <button type="button" className="btn primary lg block" autoFocus onClick={onContinue}>{t('game.refill')}</button>
            <button type="button" className="btn quiet lg block" onClick={onRestart}>{t('game.restart')}</button>
          </div>
        </Sheet>
      )}
    </AnimatePresence>
  );
}
