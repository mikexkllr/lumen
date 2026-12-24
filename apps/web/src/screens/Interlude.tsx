/**
 * The mini-game between two lessons: about a minute of quick cards or pairs from what was
 * just learned. Runs of right answers pay more, being quick is a bonus – nobody can lose,
 * and the next lesson is always one tap away.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { COMBO_MAX, interludePoints, interludeRecord, INTERLUDES_WITH_XP, mulberry32, RECALL_GAP, shuffle, starsFor, XP, type Interlude as Deck, type InterludePair, type QuickCard } from '@lumen/engine';
import { Confetti, CountUp, topicVars } from '../components/art.tsx';
import { Burst, Glow } from '../components/celebrate.tsx';
import { Lux } from '../components/Lux.tsx';
import { LuxSay } from '../components/LuxMoments.tsx';
import { Stars } from '../components/Stars.tsx';
import { EASE } from '../components/stage.tsx';
import { Icon, Logo } from '../components/ui.tsx';
import { contentLocale } from '../lib/content.ts';
import { INTERLUDE_FACE } from '../lib/gameFace.ts';
import { useInterlude } from '../lib/interlude.ts';
import { nextAfter } from '../lib/lessons.ts';
import { inline } from '../lib/markdown.tsx';
import { navigate } from '../lib/router.ts';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play, vibrate } from '../lib/sound.ts';
import { useApp } from '../lib/store.tsx';

/** Answers within this time earn the bonus. */
const QUICK_MS = { card: 7000, pair: 5000 } as const;
/** How long a right answer is celebrated before the next card comes. */
const PRAISE_MS = 620;

/** The gap in a sentence never breaks across two lines. */
const whole = (text: string) => text.replaceAll(RECALL_GAP, [...RECALL_GAP].join('\u2060'));
/** From this length on, a card is set in smaller type. */
const LONG_CARD = 70;

/** What the learner missed, to look at once more at the end. */
interface Missed { key: string; text: string; answer: string; why?: string }
interface Result { points: number; correct: number; total: number; missed: Missed[] }

/** Score, run of right answers and the little celebrations every kind of game shares. */
function useScore(color?: string) {
  const { settings } = useApp();
  const reduce = prefersReducedMotion(settings);
  const [points, setPoints] = useState(0);
  const [run, setRun] = useState(0);
  const [pop, setPop] = useState<{ key: number; gain: number; run: number } | null>(null);
  const since = useRef(Date.now());
  const hit = (limit: number): number => {
    const next = run + 1;
    // without motion there is no clock on screen, so there is none to beat
    const gain = interludePoints(next, reduce || Date.now() - since.current < limit);
    setRun(next);
    setPoints((p) => p + gain);
    setPop({ key: Date.now(), gain, run: next });
    play(settings.sound, 'correct', next);
    vibrate(settings.haptics, next >= COMBO_MAX ? [15, 30, 15] : 12);
    return gain;
  };
  const miss = () => {
    setRun(0);
    play(settings.sound, 'wrong');
    vibrate(settings.haptics, 40);
  };
  return { color, points, run, pop, hit, miss, reduce, restart: () => { since.current = Date.now(); } };
}
type Score = ReturnType<typeof useScore>;

export function Interlude({ lessonId }: { lessonId: string }) {
  const app = useApp();
  const { t, lib, settings } = app;
  const { deck, best, round } = useInterlude(lessonId);
  const meta = lib?.catalog.concepts[lessonId];
  const topic = lib?.catalog.topics.find((tp) => tp.id === meta?.topicId);
  const [result, setResult] = useState<(Result & { xp: number; record: boolean }) | null>(null);
  const startedAt = useRef(Date.now());

  // an old link, or a lesson with nothing to play yet
  useEffect(() => { if (deck === null) navigate(meta ? `topic/${meta.topicId}` : '', true); }, [deck, meta]);
  if (!deck || !topic) return <main className="loading-screen" id="main"><Logo size={36} /><span className="sr-only">{t('loading')}</span></main>;

  const finish = (r: Result) => {
    const today = app.events.filter((e) => e.type === 'interlude_completed' && e.day === app.today).length;
    app.addEvents([{ type: 'interlude_completed', topicId: topic.id, game: deck.game, points: r.points, correct: r.correct, total: r.total, durationMs: Date.now() - startedAt.current }]);
    const record = r.points > (best[deck.game] ?? 0);
    setResult({ ...r, xp: today < INTERLUDES_WITH_XP ? XP.interlude : 0, record: record && (best[deck.game] ?? 0) > 0 });
    window.scrollTo(0, 0);
    play(settings.sound, 'complete');
    vibrate(settings.haptics, [20, 60, 40]);
  };

  return (
    <div className="lesson interlude" lang={lib ? contentLocale(lib.catalog, lessonId) : undefined} style={topicVars(topic.color)}>
      {result ? <Finish lessonId={lessonId} deck={deck} result={result} best={Math.max(best[deck.game] ?? 0, result.points)} /> : <Round key={round} deck={deck} color={topic.color} seed={round} best={best[deck.game] ?? 0} onClose={() => navigate(`topic/${topic.id}`, true)} onDone={finish} />}
    </div>
  );
}

function Round({ deck, color, seed, best, onClose, onDone }: { deck: Deck; color?: string; seed: number; best: number; onClose(): void; onDone(r: Result): void }) {
  const { t } = useApp();
  const score = useScore(color);
  const { points, run, reduce } = score;
  const total = deck.game === 'pairs' ? deck.pairs.length : deck.cards.length;
  const [done, setDone] = useState(0);
  const heat = run >= COMBO_MAX ? 3 : run >= 3 ? 2 : 1;
  return (
    <>
      <div className="lesson-top">
        <div className="inner">
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('interlude.close')}><Icon name="close" size={22} /></button>
          <div className="seg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={t('interlude.progress', { n: done, total })}>
            {Array.from({ length: total }, (_, i) => <span key={i} className={`seg ${i < done ? 'done' : i === done ? 'current' : ''}`}><i /></span>)}
          </div>
          <span className={`il-score tnum ${best > 0 && points > best ? 'top' : ''}`} aria-label={t('interlude.points', { n: points })}>
            <Icon name="star" size={16} /> <motion.span key={points} initial={reduce || !points ? false : { scale: 1.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 520, damping: 18 }}>{points}</motion.span>
          </span>
        </div>
      </div>
      <main id="main" className="lesson-stage il-stage">
        <h1 className="il-chip"><span aria-hidden="true">{INTERLUDE_FACE[deck.game]}</span> {t(`interlude.${deck.game}`)}</h1>
        <div className="il-combo" aria-hidden="true">
          <AnimatePresence mode="wait">
            {run >= 2 && (
              <motion.span key={run} className={`combo heat${heat}`} initial={reduce ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={reduce ? undefined : { opacity: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 20 }}>
                <Icon name="flame" size={15} /> ×{Math.min(run, COMBO_MAX)}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        {deck.game === 'pairs' ? <Pairs deck={deck} seed={seed} score={score} onStep={setDone} onDone={onDone} /> : <Cards deck={deck} score={score} onStep={setDone} onDone={onDone} />}
      </main>
    </>
  );
}

/** "+20" flying up from where the answer was given. */
function Gain({ score }: { score: Score }) {
  const { pop, reduce, color } = score;
  if (!pop) return null;
  return (
    <div className="il-gain" key={pop.key} aria-hidden="true">
      {!reduce && <Burst power={pop.run} seed={pop.key % 997} color={color} />}
      <motion.strong initial={reduce ? { opacity: 1 } : { y: 10, opacity: 0, scale: 0.6 }} animate={reduce ? { opacity: 0 } : { y: -54, opacity: [0, 1, 1, 0], scale: 1.1 }} transition={{ duration: 0.8 }}>+{pop.gain}</motion.strong>
    </div>
  );
}

// ---------------------------------------------------------------- quick cards

function Cards({ deck, score, onStep, onDone }: { deck: Deck; score: Score; onStep(n: number): void; onDone(r: Result): void }) {
  const { t } = useApp();
  const { reduce, points, hit, miss, restart } = score;
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const missed = useRef<Missed[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const card: QuickCard = deck.cards[at];
  const truth = card.options.length === 0;
  const options = truth ? [t('interlude.false'), t('interlude.true')] : card.options;
  const two = options.length === 2;
  const right = picked !== null && picked === card.answer;
  const wrong = picked !== null && !right;

  useEffect(() => {
    restart();
    // screen readers hear the new card, the number keys work right away
    box.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  useEffect(() => {
    if (!wrong) return;
    next.current?.focus({ preventScroll: true });
    next.current?.parentElement?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [wrong, reduce]);

  const forward = (sum: number) => {
    onStep(at + 1);
    if (at + 1 < deck.cards.length) {
      setAt(at + 1);
      setPicked(null);
    } else onDone({ points: sum, correct: deck.cards.length - missed.current.length, total: deck.cards.length, missed: missed.current });
  };
  const forwardRef = useRef(forward);
  forwardRef.current = forward;

  const pick = (i: number) => {
    if (picked !== null || i >= options.length) return;
    setPicked(i);
    if (i === card.answer) hit(QUICK_MS.card);
    else {
      miss();
      missed.current.push({ key: card.key, text: card.text || card.question, answer: options[card.answer], why: card.why });
    }
  };
  // a right answer moves on by itself; after a wrong one there is time to read why
  useEffect(() => {
    if (!right) return;
    const id = setTimeout(() => forwardRef.current(points), PRAISE_MS);
    return () => clearTimeout(id);
  }, [right, points]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[1-4]$/.test(e.key)) pick(Number(e.key) - 1);
      else if (two && e.key === 'ArrowLeft') pick(0);
      else if (two && e.key === 'ArrowRight') pick(1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const question = card.question || deck.title || t('interlude.gap');
  return (
    <div className="stage-inner">
      <Glow on={right && !reduce} />
      <p className="il-question">{inline(question, 'q')}</p>
      <div className="il-deck">
        {at + 1 < deck.cards.length && <div className="il-card ghost" aria-hidden="true" />}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={card.key}
            ref={box}
            tabIndex={-1}
            role="group"
            aria-label={t('interlude.card', { n: at + 1, total: deck.cards.length })}
            className={`il-card ${right ? 'ok' : wrong ? 'bad' : ''} ${card.text ? '' : 'bare'}`}
            drag={two && picked === null && !reduce ? 'x' : false}
            dragSnapToOrigin
            dragElastic={0.7}
            onDragEnd={(_e, info) => { if (Math.abs(info.offset.x) > 90) pick(info.offset.x > 0 ? 1 : 0); }}
            whileDrag={{ rotate: 3, scale: 1.02 }}
            initial={reduce ? false : { scale: 0.92, opacity: 0, y: 14 }}
            animate={wrong && !reduce ? { x: [0, -9, 8, -5, 3, 0], scale: 1, opacity: 1, y: 0 } : { x: 0, scale: 1, opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { x: two ? (card.answer ? 340 : -340) : 0, y: two ? 0 : -180, opacity: 0, rotate: two ? (card.answer ? 14 : -14) : 0, transition: { duration: 0.24 } }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            {card.text ? <p className={card.text.length > LONG_CARD ? 'long' : undefined}>{inline(whole(card.text), 'c')}</p> : <span className="il-face" aria-hidden="true">🤔</span>}
          </motion.div>
        </AnimatePresence>
        {right && <Gain score={score} />}
      </div>
      {!reduce && <div className="il-clock" aria-hidden="true"><i key={card.key} style={{ animationDuration: `${QUICK_MS.card}ms`, animationPlayState: picked === null ? 'running' : 'paused' }} /></div>}
      <div className={`il-options ${two ? 'two' : ''}`}>
        {options.map((o, i) => (
          <button key={o} type="button" className="il-option" data-state={picked === null ? undefined : i === card.answer ? 'ok' : i === picked ? 'bad' : 'off'} aria-disabled={picked !== null || undefined} onClick={() => pick(i)}>
            {two && i === 0 && <span className="arrow" aria-hidden="true">←</span>}
            <span>{inline(o, `o${i}`)}</span>
            {two && i === 1 && <span className="arrow" aria-hidden="true">→</span>}
          </button>
        ))}
      </div>
      <div className="il-feedback" role="status">
        {right && <span className="sr-only">{t('interlude.right')}</span>}
        {wrong && (
          <motion.div className="il-why" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <p><strong>{t('interlude.answer')} {inline(options[card.answer], 'a')}</strong>{card.why && <> <span>{inline(card.why, 'w')}</span></>}</p>
            <button ref={next} type="button" className="btn primary" onClick={() => forward(points)}>{t('player.continue')} <Icon name="arrow" size={17} className="arrow" /></button>
          </motion.div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- pairs

type Side = 'a' | 'b';
interface Tile { id: string; side: Side; pair: number; text: string }

function tilesOf(pairs: readonly InterludePair[], seed: number): Record<Side, Tile[]> {
  const side = (s: Side) => shuffle(pairs.map((p, i): Tile => ({ id: `${s}${i}`, side: s, pair: i, text: p[s] })), mulberry32(seed * 2 + (s === 'a' ? 1 : 2)));
  return { a: side('a'), b: side('b') };
}

function Pairs({ deck, seed, score, onStep, onDone }: { deck: Deck; seed: number; score: Score; onStep(n: number): void; onDone(r: Result): void }) {
  const { t, settings } = useApp();
  const { reduce, points, hit, miss, restart } = score;
  const tiles = useMemo(() => tilesOf(deck.pairs, seed), [deck, seed]);
  const [held, setHeld] = useState<Tile | null>(null);
  const [found, setFound] = useState<number[]>([]);
  const [clash, setClash] = useState<string[]>([]);
  const missed = useRef(new Map<number, Missed>());
  const complete = found.length === deck.pairs.length;

  useEffect(() => {
    if (!complete) return;
    const id = setTimeout(() => onDone({ points, correct: deck.pairs.length - missed.current.size, total: deck.pairs.length, missed: [...missed.current.values()] }), PRAISE_MS + 200);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, points]);
  useEffect(() => {
    if (!clash.length) return;
    const id = setTimeout(() => setClash([]), 500);
    return () => clearTimeout(id);
  }, [clash]);

  const tap = (tile: Tile) => {
    if (found.includes(tile.pair)) return;
    if (!held || held.side === tile.side) {
      play(settings.sound, 'tap');
      setHeld(held?.id === tile.id ? null : tile);
      return;
    }
    setHeld(null);
    if (held.pair === tile.pair) {
      hit(QUICK_MS.pair);
      restart();
      setFound([...found, tile.pair]);
      onStep(found.length + 1);
    } else {
      miss();
      setClash([held.id, tile.id]);
      const { a, b } = deck.pairs[held.pair];
      missed.current.set(held.pair, { key: `${held.pair}`, text: a, answer: b });
    }
  };
  return (
    <div className="stage-inner">
      <Glow on={complete && !reduce} />
      <p className="il-question">{inline(deck.title ?? t('interlude.pairsHint'), 'q')}</p>
      <div className="il-pairs">
        {(['a', 'b'] as const).map((side) => (
          <div key={side} className="il-column">
            {tiles[side].map((tile) => {
              const ok = found.includes(tile.pair);
              return (
                <motion.button
                  key={tile.id}
                  type="button"
                  className="il-tile"
                  aria-pressed={held?.id === tile.id}
                  data-state={ok ? 'ok' : clash.includes(tile.id) ? 'bad' : undefined}
                  aria-disabled={ok || undefined}
                  onClick={() => tap(tile)}
                  animate={reduce ? undefined : ok ? { scale: [1, 1.07, 1] } : clash.includes(tile.id) ? { x: [0, -7, 6, -3, 0] } : { scale: 1, x: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  {ok && <Icon name="check" size={16} />}<span>{inline(tile.text, tile.id)}</span>
                </motion.button>
              );
            })}
          </div>
        ))}
        <Gain score={score} />
      </div>
      <p className="sr-only" role="status">{clash.length ? t('interlude.noPair') : found.length ? t('interlude.pairFound', { n: found.length, total: deck.pairs.length }) : ''}</p>
    </div>
  );
}

// ---------------------------------------------------------------- the end

function Finish({ lessonId, deck, result, best }: { lessonId: string; deck: Deck; result: Result & { xp: number; record: boolean }; best: number }) {
  const { t, lib, settings, progress } = useApp();
  const reduce = prefersReducedMotion(settings);
  const topic = lib?.catalog.topics.find((tp) => tp.id === lib.catalog.concepts[lessonId]?.topicId);
  const next = lib ? nextAfter(lib.catalog, topic, lessonId, progress.completedConcepts, settings.depth).next : null;
  const stars = starsFor(result.total, result.correct);
  const [line] = useState(() => t(stars === 3 ? 'interlude.lux3' : stars === 2 ? 'interlude.lux2' : 'interlude.lux1'));
  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay, ease: EASE } });
  useEffect(() => {
    if (!result.record) return;
    const id = setTimeout(() => play(settings.sound, 'achievement'), 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <main className="complete" id="main">
      {(stars === 3 || result.record) && <Confetti reduce={reduce} color={topic?.color} />}
      <div className="complete-inner">
        <div className="complete-lux rays"><LuxSay mood={stars === 3 || result.record ? 'party' : 'cheer'} size={104} still={reduce} className="stacked">{line}</LuxSay></div>
        <div className="complete-stars"><Stars n={stars} size={50} show /></div>
        <motion.div {...rise(0.15)}>
          <p className="eyebrow">{t('interlude.chip')} · {t(`interlude.${deck.game}`)}</p>
          <h1 className="page-title il-total"><CountUp to={result.points} reduce={reduce} /> <span>{t('interlude.pointsWord')}</span></h1>
          <p className={`il-best ${result.record ? 'new' : ''}`}><Icon name="trophy" size={16} /> {result.record ? t('interlude.record') : t('interlude.best', { n: best })}</p>
        </motion.div>
        <motion.p className="lead" style={{ margin: '10px 0 0' }} {...rise(0.25)}>{t('interlude.result', { n: result.correct, total: result.total })}{result.xp > 0 && <> · <strong className="il-xp">+{result.xp} XP</strong></>}</motion.p>
        {result.missed.length > 0 && (
          <motion.section className="il-missed" aria-labelledby="il-missed" {...rise(0.35)}>
            <h2 id="il-missed"><Lux mood="idle" size={30} still={reduce} /> {t('interlude.missed')}</h2>
            <ul>{result.missed.map((m) => <li key={m.key}><span>{inline(whole(m.text), `m${m.key}`)}</span><strong>{inline(m.answer, `n${m.key}`)}</strong>{m.why && <small>{inline(m.why, `y${m.key}`)}</small>}</li>)}</ul>
          </motion.section>
        )}
        <motion.div className="complete-actions" {...rise(0.45)}>
          {next && <button type="button" className="btn primary lg block" autoFocus onClick={() => navigate(`learn/${next}`, true)}>{t('complete.next')} <Icon name="arrow" size={18} className="arrow" /></button>}
          <button type="button" className={`btn lg block ${next ? '' : 'primary'}`} onClick={() => navigate(`play/${lessonId}/${Date.now().toString(36)}`, true)}><Icon name="reset" size={17} /> {t('interlude.again')}</button>
          <button type="button" className="btn lg block quiet" onClick={() => navigate('', true)}>{t('complete.home')}</button>
        </motion.div>
      </div>
    </main>
  );
}

/** On the screen after a lesson: the way into the mini-game. */
export function InterludeTeaser({ lessonId }: { lessonId: string }) {
  const { t, settings } = useApp();
  const { deck, best } = useInterlude(lessonId);
  const reduce = prefersReducedMotion(settings);
  if (!deck) return null;
  const record = best[deck.game] ?? 0;
  return (
    <motion.section className="il-teaser" aria-labelledby="il-teaser" initial={reduce ? false : { opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.45 }}>
      <span className="il-teaser-face" aria-hidden="true">{INTERLUDE_FACE[deck.game]}</span>
      <div>
        <p className="eyebrow">{t('interlude.chip')} · {t('interlude.minute')}</p>
        <h2 id="il-teaser">{t(`interlude.${deck.game}`)}</h2>
        <p>{record ? t('interlude.beat', { n: record }) : t(`interlude.${deck.game}Text`)}</p>
      </div>
      <button type="button" className="btn primary" onClick={() => navigate(`play/${lessonId}`)}><Icon name="play" size={16} /> {t('game.play')}</button>
    </motion.section>
  );
}
