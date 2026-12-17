/** Pieces every lesson screen is built from: the sliding stage, the bar at the bottom, Lux's walk through a text. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../lib/store.tsx';
import { preloadSpeech, speak, stopSpeaking, useSpeaking } from '../lib/voice.ts';
import { Icon } from './ui.tsx';

export const EASE = [0.2, 0.8, 0.2, 1] as const;

/** One screen of a lesson; a new one slides in. */
export function Stage({ children, reduce }: { children: React.ReactNode; reduce: boolean }) {
  return (
    <main className="lesson-stage" id="main">
      <motion.div className="stage-inner" initial={reduce ? false : { opacity: 0, x: 32 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.32, ease: EASE }}>
        {children}
      </motion.div>
    </main>
  );
}

/** Reads a text aloud in Lux's voice; a second tap stops him. */
export function SayButton({ text, locale }: { text: string; locale: string }) {
  const { t } = useApp();
  const speaking = useSpeaking();
  const [mine, setMine] = useState(false);
  useEffect(() => { if (!speaking) setMine(false); }, [speaking]);
  const on = mine && speaking;
  return (
    <button type="button" className={`say-btn ${on ? 'on' : ''}`} aria-pressed={on} aria-label={t('player.readAloud')} title={t('player.readAloud')} onClick={() => { if (on) return stopSpeaking(); setMine(true); speak(text, { locale }); }}>
      <Icon name={on ? 'stop' : 'volume'} size={16} />
    </button>
  );
}

/**
 * Lux walks through a script beat by beat. With his voice on, a beat lasts as long as he
 * speaks it; without (or when no voice is to be had) the beats follow at reading pace.
 * `lit` is how many beats have been reached – the text lights up along with it.
 */
export function useGuide(script: string[], o: { locale: string; voice: boolean; reduce: boolean; skip?: (i: number) => boolean }) {
  const [at, setAt] = useState(0);
  const [started, setStarted] = useState(false);
  const skip = useRef(o.skip);
  skip.current = o.skip;
  // fetch the clips ahead, so the beats follow each other without a gap (only if Lux is going to speak)
  useEffect(() => {
    if (o.voice) preloadSpeech(script, o.locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.voice]);
  useEffect(() => {
    if (at >= script.length) return;
    let cancelled = false;
    let timer = 0;
    const next = () => {
      if (cancelled) return;
      setStarted(false);
      setAt((i) => i + 1);
    };
    if (skip.current?.(at)) {
      next();
      return;
    }
    const timed = () => {
      setStarted(true);
      timer = window.setTimeout(next, o.reduce ? 0 : Math.min(2400, 450 + script[at].length * 13));
    };
    if (!o.voice) {
      timed();
      return () => { cancelled = true; clearTimeout(timer); };
    }
    const speech = speak(script[at], { locale: o.locale, auto: true, onStart: () => { if (!cancelled) setStarted(true); } });
    void speech.finished.then((spoken) => {
      if (cancelled) return;
      if (spoken) timer = window.setTimeout(next, 180);
      else timed();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, o.voice, o.reduce, script]);
  const replay = useCallback((from = 0) => { setStarted(false); setAt(from); }, []);
  const finish = useCallback(() => { setStarted(true); setAt(script.length); }, [script.length]);
  return { at, lit: Math.min(script.length, at + (started ? 1 : 0)), done: at >= script.length, replay, finish };
}

/** Fixed bottom bar; Enter triggers the primary action unless focus is on an interactive element. */
export function Footer({ state, children, onEnter, peek }: { state: 'idle' | 'correct' | 'wrong' | 'revealed'; children: React.ReactNode; onEnter?: () => void; peek?: React.ReactNode }) {
  useEffect(() => {
    if (!onEnter) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented) return;
      // the target as well: the field that just sent an answer may be gone by now, and its Enter must not go on
      const own = (el: Element | null) => !!el && (['INPUT', 'TEXTAREA', 'BUTTON', 'A'].includes(el.tagName) || el.getAttribute('role') === 'slider');
      if (own(document.activeElement) || (e.target instanceof Element && own(e.target))) return;
      e.preventDefault();
      onEnter();
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, [onEnter]);
  return (
    <div className="lesson-foot" data-state={state}>
      <div className="foot-inner">{peek}{children}</div>
    </div>
  );
}
