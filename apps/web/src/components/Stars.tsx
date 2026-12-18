import { motion } from 'motion/react';
import { useEffect } from 'react';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play } from '../lib/sound.ts';
import { useApp } from '../lib/store.tsx';
import { EASE } from './stage.tsx';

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
