/**
 * Focused micro-learning player. Top: close + segmented progress + combo.
 * Middle: one step at a time (slides in). Bottom: action bar that turns into
 * a feedback panel (correct / wrong / solution). Two attempts per problem,
 * "show solution" at any time after the first miss.
 *
 * A lesson is short – a handful of steps of one depth tier (see lessons.ts in
 * the engine). What used to be stages inside one long lesson are lessons of
 * their own now, so there is nothing to resume in the middle.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildExplainContext,
  buildTutorContext,
  type RecallCheck,
  checkProblem,
  dailyPuzzle,
  deriveAchievements,
  levelInfo,
  openMistakes,
  deriveRating,
  initialState,
  isAnswered,
  placementRecommendation,
  prerequisiteItems,
  randomSeed,
  referenceSolve,
  resolveProblem,
  type ProblemStep,
  type ResolvedProblem,
  type Step,
  type TutorStatus,
  bestStars,
  isTurn,
  starsFor,
  talkProblem,
} from '@lumen/engine';
import { Practice } from '../components/Practice.tsx';
import { LearningAid } from '../components/LearningAid.tsx';
import { learnedChecks, lessonNote, lessonSupport, workedExamples, type Support } from '../lib/scaffolding.ts';
import { contentLocale } from '../lib/content.ts';
import { translate } from '../lib/i18n.ts';
import { preferredLocale } from '../lib/locales.ts';
import { Confetti, CountUp, topicVars } from '../components/art.tsx';
import { Burst, Glow } from '../components/celebrate.tsx';
import { Icon, Note, useConfirm } from '../components/ui.tsx';
import { Lux, type LuxMood } from '../components/Lux.tsx';
import { LuxPeek, LuxPop, LuxSay, type LuxPopData } from '../components/LuxMoments.tsx';
import { GameStart, Hearts, HEARTS, HeartsEmpty } from '../components/game.tsx';
import { Stars } from '../components/Stars.tsx';
import { LuxStage } from './LuxStage.tsx';
import { EASE, Footer, SayButton, Stage, useGuide } from '../components/stage.tsx';
import { StreakParty } from '../components/Streaks.tsx';
import { depthOfLesson, lessonName, lessonTag, nextAfter } from '../lib/lessons.ts';
import { useSocial } from '../lib/socialContext.tsx';
import { setMonitoringContext } from '../lib/monitoring.ts';
import { social } from '../lib/social.ts';
import { LuxButton, LuxChat, useLux, type LuxOpener } from '../components/LuxChat.tsx';
import { inline, Markdown } from '../lib/markdown.tsx';
import { reportProblem } from '../lib/report.ts';
import { navigate } from '../lib/router.ts';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play, vibrate } from '../lib/sound.ts';
import { beats, speak, stopSpeaking, useSpeaking } from '../lib/voice.ts';
import { useApp, type NewEvent } from '../lib/store.tsx';
import { VIEWS, Visual } from '../widgets/index.tsx';
import { AppContext } from '../lib/context.ts';
import { SubjectArt, type Subject } from '../components/SubjectArt.tsx';
import { TIER_COLORS } from '../lib/gamify.ts';
import { InterludeTeaser } from './Interlude.tsx';

export type PlayerMode = { kind: 'lesson'; conceptId: string; sample?: boolean } | { kind: 'review'; itemIds: string[]; unitId?: string } | { kind: 'placement' } | { kind: 'daily' } | { kind: 'mistakes'; topicId: string };

interface PlayItem {
  key: string;
  step: Step;
  conceptId?: string;
  topicId?: string;
  itemId?: string;
  seed: number;
  /** Revisiting an earlier mistake: the learner's wrong answer, Lux explains it first. */
  revisit?: { state: unknown };
  /** One-tap recall check after a plain explain screen, built from its key terms. */
  recall?: RecallCheck;
  support?: Support;
}

type Phase = 'answering' | 'wrong' | 'correct' | 'revealed';

const TUTOR_STATUS: Record<Phase, Exclude<TutorStatus, 'explain'>> = { answering: 'unanswered', wrong: 'wrong', correct: 'correct', revealed: 'revealed' };

/** Read a fallback lesson in its original language, including during mixed reviews. */
function lessonLocale(app: ReturnType<typeof useApp>, item: PlayItem) {
  const catalog = app.lib?.catalog;
  if (!item.conceptId) return catalog?.placement?.locale ?? app.settings.locale;
  return catalog ? contentLocale(catalog, item.conceptId) : app.settings.locale;
}

function lessonTitles(app: ReturnType<typeof useApp>, item: PlayItem): { course?: string; lesson?: string } {
  const lib = app.lib;
  return {
    course: item.topicId ? lib?.catalog.topics.find((tp) => tp.id === item.topicId)?.title : undefined,
    lesson: item.conceptId ? lib?.catalog.concepts[item.conceptId]?.title : undefined,
  };
}

interface Outcome {
  problem: boolean;
  firstTry: boolean;
  correct: boolean;
  /** Set when the learner went wrong – used for the review with Lux at the end. */
  mistake?: { item: PlayItem; state: unknown };
}

/** At most this many mistakes are revisited in one go. */
const MAX_REVISITS = 12;

/** A public sample is the real player with an isolated, in-memory session. No account
 * progress or tip flags are written and only the authored, local tutor is available. */
export function SampleLesson({ id, area }: { id: string; area: Subject }) {
  const app = useApp();
  const { t, settings, updateSettings } = app;
  const [voice, setVoice] = useState(false);
  const [result, setResult] = useState<Outcome[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!result) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [result]);
  const sample: typeof app = {
    ...app,
    settings: { ...settings, voice, tutor: false, tutorByok: null, seenTips: ['hello', 'help'] },
    updateSettings: (patch) => { if (patch.voice !== undefined) setVoice(patch.voice); },
    addEvents: () => [],
  };
  if (!result) return (
    <AppContext.Provider value={sample}>
      <Player mode={{ kind: 'lesson', conceptId: id, sample: true }} onSampleDone={setResult} />
    </AppContext.Provider>
  );
  const problems = result.filter((o) => o.problem);
  return (
    <main id="main" className="complete">
      {!prefersReducedMotion(settings) && <Confetti />}
      <div className="complete-inner fade-in">
        <Lux mood="cheer" size={120} still={prefersReducedMotion(settings)} />
        <h1 ref={heading} tabIndex={-1}>{t('welcome.finished')}</h1>
        <p className="lead">{t('welcome.sampleScore', { done: problems.filter((o) => o.correct).length, n: problems.length })}</p>
        <div className="complete-actions">
          <button type="button" className="btn primary lg" onClick={() => {
            updateSettings({ interests: [area, ...settings.interests.filter((i) => i !== area)] });
            navigate('onboarding', true);
          }}>{t('welcome.plan')} <Icon name="arrow" /></button>
          <button type="button" className="btn quiet" onClick={() => navigate('welcome', true)}>{t('welcome.another')}</button>
        </div>
      </div>
    </main>
  );
}

export function Player({ mode, onSampleDone }: { mode: PlayerMode; onSampleDone?(outcomes: Outcome[]): void }) {
  const app = useApp();
  const { lib, t } = app;
  const [items, setItems] = useState<PlayItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [done, setDone] = useState(false);
  const [combo, setCombo] = useState(0);
  const [placementResult, setPlacementResult] = useState<{ topic: string; unit?: string } | null>(null);
  /** Lux walks through the mistakes of the finished session. */
  const [reviewing, setReviewing] = useState(false);
  const [lessonMistakes, setLessonMistakes] = useState(0);
  /** Lux drops in with a short line: at the start of a lesson and before its last step. */
  const [pop, setPop] = useState<LuxPopData | null>(null);
  /** Games: hearts left; every miss costs one. */
  const [hearts, setHearts] = useState(HEARTS);
  const [run, setRun] = useState(0);
  const startedAt = useRef(Date.now());
  const xpBefore = useRef(app.progress.xpTotal);
  const before = useRef<Snapshot | null>(null);
  if (!before.current) before.current = snapshot(app);
  const pulledPrereqs = useRef(false);
  const reduce = prefersReducedMotion(app.settings);
  const confirm = useConfirm();

  useEffect(() => {
    if (!lib) return;
    let cancelled = false;
    const findItem = async (itemId: string): Promise<PlayItem | null> => {
      const found = await lib.step(itemId);
      if (!found) return null;
      const seed = randomSeed();
      return { key: `${itemId}#${seed}`, step: found.step, conceptId: found.lesson.id, topicId: lib.catalog.concepts[found.lesson.id]?.topicId, itemId, seed };
    };
    (async () => {
      try {
        let list: PlayItem[] = [];
        if (mode.kind === 'lesson') {
          const c = await lib.concept(mode.conceptId);
          const topicId = lib.catalog.concepts[c.id].topicId;
          const { concepts } = await lib.topic(topicId);
          const support = lessonSupport(c, concepts);
          const checks = learnedChecks(c, concepts, app.progress.completedConcepts);
          list = c.steps.map((s) => ({ key: s.id, step: s, conceptId: c.id, topicId, seed: 0, support: support.get(s.id), recall: checks.get(s.id) }));
        } else if (mode.kind === 'daily') {
          const dp = dailyPuzzle(lib.catalog, app.today);
          if (!dp) throw new Error('No daily puzzle available');
          const c = await lib.concept(dp.conceptId);
          const step = c.steps.find((s) => s.id === dp.itemId);
          if (step) list = [{ key: `daily-${app.today}`, step, conceptId: dp.conceptId, topicId: dp.topicId, seed: dp.seed }];
        } else if (mode.kind === 'mistakes') {
          for (const m of openMistakes(app.events, { topicId: mode.topicId }).slice(-MAX_REVISITS)) {
            // the step may sit in another lesson by now (older mistakes name the whole concept)
            const found = await lib.step(m.stepId).catch(() => null);
            if (found?.step.kind === 'problem') list.push({ key: `rev-${m.stepId}`, step: found.step, conceptId: found.lesson.id, topicId: m.topicId, seed: m.seed, revisit: { state: m.state } });
          }
          if (!list.length) throw new Error(t('mistakes.none'));
        } else if (mode.kind === 'review') {
          for (const itemId of mode.itemIds) {
            const it = await findItem(itemId);
            if (it) list.push(it);
          }
        } else {
          const p = lib.catalog.placement;
          if (!p) throw new Error('Keine Einstufung vorhanden');
          list = p.items.map((it) => ({ key: it.step.id!, step: it.step as ProblemStep, seed: 0 }));
        }
        if (!cancelled) setItems(list);
      } catch (e) {
        if (!cancelled) setError(String((e as Error).message));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, JSON.stringify(mode)]);

  const item = items?.[index];
  // Long boards and feedback panels can end below the fold. Each new step starts at the top.
  useEffect(() => { window.scrollTo(0, 0); }, [item?.key, done, run]);
  const topic = lib?.catalog.topics.find((tp) => tp.id === (item?.topicId ?? (mode.kind === 'lesson' ? lib.catalog.concepts[mode.conceptId]?.topicId : undefined)));

  const finish = (finalOutcomes: Outcome[]) => {
    const problems = finalOutcomes.filter((o) => o.problem);
    const durationMs = Date.now() - startedAt.current;
    const evts: NewEvent[] = [];
    if (reviewing || mode.kind === 'mistakes') {
      // a mistakes review only logs its attempts
    } else if (mode.kind === 'lesson' && items?.[0]) {
      evts.push({ type: 'concept_completed', conceptId: mode.conceptId, topicId: items[0].topicId!, problems: problems.length, firstTryCorrect: problems.filter((o) => o.firstTry).length, durationMs });
    } else if (mode.kind === 'review') {
      evts.push({ type: 'review_session_completed', items: problems.length, correct: problems.filter((o) => o.correct).length, unitId: mode.unitId });
    } else if (mode.kind === 'placement' && lib?.catalog.placement) {
      const rec = placementRecommendation(lib.catalog.placement, finalOutcomes.map((o) => o.correct));
      evts.push({ type: 'placement_completed', topicId: rec.topic, unitId: rec.unit, correct: problems.filter((o) => o.correct).length, total: problems.length });
      const path = lib.catalog.paths.find((p) => p.topics.includes(rec.topic));
      app.updateSettings({ startAt: rec, pathId: path?.id ?? app.settings.pathId, onboarded: true });
      setPlacementResult(rec);
    }
    app.addEvents(evts);
    play(app.settings.sound, 'complete');
    vibrate(app.settings.haptics, [20, 60, 40]);
    if (onSampleDone) onSampleDone(finalOutcomes);
    else setDone(true);
  };

  const advance = (o: Outcome & { rating?: 1 | 2 | 3 | 4 }) => {
    if (mode.kind === 'review' && item?.itemId && o.rating === 1 && !pulledPrereqs.current && lib) {
      pulledPrereqs.current = true;
      const exclude = new Set(items!.map((i) => i.itemId!).filter(Boolean));
      const extra = prerequisiteItems(item.itemId, app.reviewItems, lib.catalog, exclude, 2);
      Promise.all(
        extra.map(async (x) => {
          const c = await lib.concept(x.conceptId);
          const step = c.steps.find((s) => s.id === x.itemId);
          const seed = randomSeed();
          return step ? ({ key: `${x.itemId}#${seed}`, step, conceptId: x.conceptId, topicId: x.topicId, itemId: x.itemId, seed } as PlayItem) : null;
        }),
      ).then((more) => setItems((cur) => (cur ? [...cur, ...(more.filter(Boolean) as PlayItem[])] : cur)));
    }
    if (o.problem) setCombo((c) => (o.firstTry ? c + 1 : 0));
    const next = [...outcomes, o];
    setOutcomes(next);
    setStepDone(false);
    if (items && index + 1 < items.length) {
      setIndex(index + 1);
    } else finish(next);
  };

  // Lux drops in: when a lesson without an intro screen starts, and before the last step.
  const lessonMeta = mode.kind === 'lesson' ? lib?.catalog.concepts[mode.conceptId] : undefined;
  const game = lessonMeta?.mode === 'game' && !reviewing;
  const led = lessonMeta?.mode === 'lux' && !reviewing;
  const count = items?.length ?? 0;
  useEffect(() => {
    // a game and a conversation with Lux open on their own
    if (!items || done || reviewing || game || led) return;
    const first = items[0]?.step;
    let next: Omit<LuxPopData, 'key'> | null = null;
    if (index === 0 && !(first?.kind === 'explain' && first.intro)) {
      if (mode.kind === 'lesson' && lessonMeta) {
        const depth = depthOfLesson(lessonMeta);
        next = depth === 3 ? { text: t('luxPop.expert'), mood: 'wow' } : depth === 2 ? { text: t('luxPop.deeper'), mood: 'cheer' } : (lessonMeta.part ?? 1) > 1 ? { text: t('luxPop.part', { n: lessonMeta.part, total: lessonMeta.parts }), mood: 'wave' } : { text: t('luxPop.start'), mood: 'wave' };
      } else if (mode.kind === 'review') next = { text: t('luxPop.review'), mood: 'wave' };
      else if (mode.kind === 'daily') next = { text: t('luxPop.daily'), mood: 'wow' };
    } else if (mode.kind === 'lesson' && count >= 4 && index === count - 1) next = { text: t('luxPop.last'), mood: 'cheer' };
    if (!next) {
      // a line from the step before must not come back when that step was answered quickly
      setPop(null);
      return;
    }
    setPop({ ...next, key: `${index}` });
    play(app.settings.sound, 'boing');
    const id = setTimeout(() => setPop(null), 2600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count, done, reviewing]);

  const startReview = () => {
    const list = outcomes.flatMap((o): PlayItem[] => {
      if (!o.mistake) return [];
      const { item: it, state } = o.mistake;
      const step = it.step.kind === 'talk' ? talkProblem(it.step) : it.step;
      return step ? [{ ...it, step, key: `${it.key}-rev`, revisit: { state } }] : [];
    }).slice(0, MAX_REVISITS);
    if (!list.length) return;
    setLessonMistakes(list.length);
    setItems(list);
    setIndex(0);
    setOutcomes([]);
    setCombo(0);
    setStepDone(false);
    setReviewing(true);
    setDone(false);
    startedAt.current = Date.now();
  };

  const restart = () => {
    setHearts(HEARTS);
    setRun((n) => n + 1);
    setIndex(0);
    setOutcomes([]);
    setCombo(0);
    setStepDone(false);
    startedAt.current = Date.now();
  };

  const exit = async () => {
    if (!done && index > 0 && !(await confirm({ title: t('player.leaveTitle'), body: t('player.leaveBody'), confirm: t('player.leaveYes'), cancel: t('player.leaveNo'), danger: true }))) return;
    if (onSampleDone) navigate('welcome', true);
    else navigate(mode.kind === 'placement' ? 'onboarding/placement' : '');
  };

  if (error) return <div className="complete"><div className="complete-inner stack" style={{ gap: 16 }}><Note tone="bad" role="alert">{error}</Note><button className="btn primary lg" onClick={() => navigate(onSampleDone ? 'welcome' : '')}>{t('complete.home')}</button></div></div>;
  if (!items) return <div className="loading-screen"><span className="spinner" aria-hidden="true" /><span className="sr-only" aria-busy="true">{t('loading')}</span></div>;
  if (done && (reviewing || mode.kind === 'mistakes')) return <MistakesDone outcomes={outcomes} topicId={topic?.id} afterLesson={reviewing ? lessonMistakes : 0} nextConcept={mode.kind === 'lesson' ? mode.conceptId : undefined} />;
  if (done) return <Complete mode={mode} outcomes={outcomes} xpGained={app.progress.xpTotal - xpBefore.current} placementResult={placementResult} durationMs={Date.now() - startedAt.current} topicId={topic?.id} before={before.current!} onReviewMistakes={startReview} onReplay={() => { before.current = snapshot(app); xpBefore.current = app.progress.xpTotal; restart(); setDone(false); }} />;

  return (
    <div className="lesson" lang={item && lessonLocale(app, item)} style={topicVars(topic?.color)}>
      <div className="lesson-top">
        <div className="inner">
          <button className="icon-btn" onClick={exit} aria-label={t('player.close')}>
            <Icon name="close" size={22} />
          </button>
          <div className="seg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={index + 1} aria-label={t('player.progress', { n: index + 1, total: items.length })}>
            {items.map((it, i) => <span key={it.key} className={`seg ${i < index || (i === index && stepDone) ? 'done' : i === index ? 'current' : ''} ${i === index && stepDone ? 'just' : ''}`}><i /></span>)}
          </div>
          <span className="step-count tnum" aria-hidden="true">{index + 1} / {items.length}</span>
          {game && index > 0 && <Hearts left={hearts} />}
          <AnimatePresence initial={false}>
            {combo >= 2 && !game && (
              <motion.span key="combo" className={`combo heat${combo >= 10 ? 3 : combo >= 5 ? 2 : 1}`} initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }} aria-label={t('player.comboN', { n: combo })}>
                <Icon name="flame" size={15} /> <motion.span key={combo} initial={reduce ? false : { y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>{combo}</motion.span>
              </motion.span>
            )}
          </AnimatePresence>
          <button type="button" className="icon-btn voice-toggle" aria-pressed={app.settings.voice} aria-label={t(app.settings.voice ? 'voice.off' : 'voice.on')} title={t(app.settings.voice ? 'voice.off' : 'voice.on')} onClick={() => { if (app.settings.voice) stopSpeaking(); app.updateSettings({ voice: !app.settings.voice }); }}>
            <Icon name={app.settings.voice ? 'volume' : 'mute'} size={20} />
          </button>
        </div>
      </div>
      {item && lessonMeta && !game && !led && (
        <div className="lesson-crumb" data-area={topic?.area}>
          <SubjectArt area={topic?.area} />
          <span>{onSampleDone ? t('welcome.sample') : topic?.title}</span>
          <Icon name="chevron" size={14} />
          <strong>{lessonMeta.title}</strong>
        </div>
      )}
      <LuxPop pop={stepDone ? null : pop} reduce={reduce} />
      {item && <StepView key={`${item.key}-${run}`} item={item} mode={mode} combo={combo} game={game ? { round: index, rounds: items.length - 1, peek: items[1]?.step as ProblemStep | undefined, onMiss: () => setHearts((h) => Math.max(0, h - 1)) } : undefined} meta={mode.kind === 'lesson' ? { problems: items.filter((it) => isTurn(it.step)).length, part: lessonTag(lessonMeta, t), minutes: lessonMeta?.estimated_minutes } : undefined} onConcluded={() => setStepDone(true)} onDone={advance} />}
      <HeartsEmpty open={game && hearts === 0} onContinue={() => setHearts(HEARTS)} onRestart={restart} />
    </div>
  );
}

type LogBase = { stepId: string; conceptId?: string; topicId?: string; context: 'lesson' | 'review' | 'unit-review' | 'placement' | 'daily' | 'mistakes'; seed: number };

/** Set while a game is played: which round it is and what a miss costs. */
interface GameInfo {
  round: number;
  rounds: number;
  /** The first round, for the picture on the start screen. */
  peek?: ProblemStep;
  onMiss(): void;
}

interface LessonMeta {
  problems: number;
  /** "Teil 1 von 2", "Tiefer" – or null for a concept that is a single lesson. */
  part: string | null;
  minutes?: number;
}

function StepView({ item, mode, combo, game, meta, onDone, onConcluded }: { item: PlayItem; mode: PlayerMode; combo: number; game?: GameInfo; meta?: LessonMeta; onDone(o: Outcome & { rating?: 1 | 2 | 3 | 4 }): void; onConcluded(): void }) {
  const app = useApp();
  const { t, settings } = app;
  const locale = lessonLocale(app, item);
  const reduce = prefersReducedMotion(settings);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepStart = useRef(Date.now());
  const [revealed, setRevealed] = useState(false);
  const [quiz, setQuiz] = useState<'off' | 'asking' | 'right' | 'wrong'>('off');
  const [picked, setPicked] = useState<string | null>(null);
  const quizTimer = useRef<number | null>(null);
  const finished = useRef(false);
  const [luxOpen, setLuxOpen] = useState(false);
  // a crash report says which lesson, step and widget it happened in
  useEffect(() => {
    setMonitoringContext({ mode: mode.kind, concept: item.conceptId ?? null, step: item.step.id, widget: item.step.kind === 'problem' ? (item.step as ProblemStep).widget : item.step.kind === 'talk' ? `talk:${item.step.task?.widget ?? item.step.board?.widget ?? ''}` : 'explain', seed: item.seed });
    return () => setMonitoringContext({ mode: null, concept: null, step: null, widget: null, seed: null });
  }, [item.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const observation = useRef('');
  const explainLux = useLux(() => {
    const s = item.step;
    const text = s.kind === 'explain' ? [s.title, s.body, revealed ? s.reveal?.body : undefined].filter(Boolean).join('\n') : '';
    return { ...buildExplainContext(text, { locale, ...lessonTitles(app, item) }), observation: observation.current || undefined };
  });
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => () => { stopSpeaking(); if (quizTimer.current) clearTimeout(quizTimer.current); }, []);
  const logBase: LogBase = {
    stepId: item.step.id,
    conceptId: item.conceptId,
    topicId: item.topicId,
    context: item.revisit || mode.kind === 'mistakes' ? 'mistakes' : mode.kind === 'lesson' ? 'lesson' : mode.kind === 'placement' ? 'placement' : mode.kind === 'daily' ? 'daily' : mode.unitId ? 'unit-review' : 'review',
    seed: item.seed,
  };

  if (item.step.kind === 'explain') {
    const s = item.step;
    const needsReveal = !!s.reveal && !revealed;
    const check = mode.kind === 'lesson' ? item.recall : undefined;
    const finish = () => {
      if (finished.current) return;
      finished.current = true;
      if (quizTimer.current) clearTimeout(quizTimer.current);
      app.addEvents([{ type: 'attempt', ...logBase, problem: false, correct: true, final: true, attemptNo: 1, hintsUsed: 0, durationMs: Date.now() - stepStart.current, difficulty: 1 }]);
      onDone({ problem: false, firstTry: true, correct: true });
    };
    const go = () => {
      if (needsReveal) {
        setRevealed(true);
        play(settings.sound, 'reveal');
        return;
      }
      // reading becomes retrieval: one tap on the key term before moving on
      if (check && quiz === 'off') {
        stopSpeaking();
        setLuxOpen(false);
        setQuiz('asking');
        return;
      }
      finish();
    };
    const pick = (opt: string) => {
      if (!check || quiz !== 'asking') return;
      const right = opt === check.answer;
      setPicked(opt);
      setQuiz(right ? 'right' : 'wrong');
      play(settings.sound, right ? 'correct' : 'wrong');
      if (right) quizTimer.current = window.setTimeout(finish, reduce ? 600 : 950);
    };
    if (game) return <GameStart step={s} rounds={game.rounds} best={item.conceptId ? (bestStars(app.events).get(item.conceptId) ?? 0) : 0} peek={game.peek ? { widget: game.peek.widget, params: game.peek.params } : undefined} onStart={() => { play(settings.sound, 'levelUp'); finish(); }} />;
    if (s.intro) return <IntroView item={item} step={s} meta={meta} headingRef={headingRef} onFinish={finish} />;
    if (check && quiz !== 'off') {
      return (
        <>
          <Stage reduce={reduce}>
            <span className="step-chip"><Icon name="zap" size={13} /> {t('recall.chip')}</span>
            <h1 className="recall-title">{t('recall.prompt')}</h1>
            <Markdown text={quiz === 'asking' ? check.text : s.body} className="explain-body recall-body" />
            <div className="recall-opts" role="group" aria-label={t('recall.prompt')}>
              {check.options.map((opt, i) => (
                <button key={opt} type="button" className={`recall-opt ${quiz === 'asking' ? '' : opt === check.answer ? 'ok' : opt === picked ? 'bad' : 'dim'}`} disabled={quiz !== 'asking'} onClick={() => pick(opt)} autoFocus={i === 0}>
                  {opt}
                </button>
              ))}
            </div>
            {quiz !== 'asking' && <p className={`recall-note ${quiz}`} role="status">{quiz === 'right' ? t('recall.right') : t('recall.wrong', { term: check.answer })}</p>}
          </Stage>
          <Footer state="idle" onEnter={quiz === 'asking' ? undefined : finish}>
            <div className="foot-actions">
              <button className={`btn grow ${quiz === 'asking' ? '' : 'primary'}`} onClick={finish}>{quiz === 'asking' ? t('recall.skip') : t('player.continue')}</button>
            </div>
          </Footer>
        </>
      );
    }
    return (
      <>
        <Stage reduce={reduce}>
          <div className="step-head">
            {(s.visual?.interactive || s.reveal) && <span className="step-chip"><Icon name={s.visual?.interactive ? 'sparkles' : 'eye'} size={13} /> {s.visual?.interactive ? t('player.tryIt') : t('player.think')}</span>}
            {mode.kind !== 'placement' && <SayButton text={[s.title, s.body, revealed ? s.reveal?.body : undefined].filter(Boolean).join('. ')} locale={locale} />}
          </div>
          <h1 ref={headingRef} tabIndex={-1} className={s.title ? 'explain-title' : 'sr-only'}>{s.title ?? t('player.idea')}</h1>
          <Markdown text={s.body} className="explain-body" />
          {s.visual && <Visual watch={s.watch} widget={s.visual.widget} params={s.visual.params} locale={locale} alt={s.visual.alt} interactive={s.visual.interactive} onChange={(info) => { observation.current = info.description; }} />}
          {s.image && (
            <figure className="visual">
              <img src={s.image.src} alt={s.image.alt} style={{ maxWidth: '100%', borderRadius: 'var(--r)' }} />
              {s.image.caption && <figcaption className="small muted">{s.image.caption}</figcaption>}
            </figure>
          )}
          {s.reveal && (
            <div className="reveal-box">
              <AnimatePresence mode="wait" initial={false}>
                {revealed ? (
                  <motion.div key="body" className="reveal-body" initial={reduce ? false : { opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3, ease: EASE }} role="status">
                    <Markdown text={s.reveal.body} />
                  </motion.div>
                ) : (
                  <motion.button key="btn" type="button" className="reveal-btn" onClick={go} exit={{ opacity: 0 }}>
                    <Icon name="eye" size={18} /> {s.reveal.label ?? t('player.reveal')}
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          )}
        </Stage>
        <Footer state="idle" onEnter={luxOpen ? undefined : go}>
          <div className="foot-actions">
            {mode.kind !== 'placement' && <LuxButton onClick={() => setLuxOpen(true)} label={t('lux.ask')} reduce={reduce} />}
            <button className={`btn grow ${needsReveal ? '' : 'primary'}`} onClick={go} autoFocus>{needsReveal ? t('player.reveal') : t('player.continue')}</button>
          </div>
        </Footer>
        <LuxChat open={luxOpen} onClose={() => setLuxOpen(false)} lux={explainLux} status="explain" reduce={reduce} />
      </>
    );
  }
  if (item.step.kind === 'talk') {
    return (
      <LuxStage
        step={item.step}
        titles={lessonTitles(app, item)}
        color={app.lib?.catalog.topics.find((tp) => tp.id === item.topicId)?.color}
        onAttempt={(a) => app.addEvents([{ type: 'attempt', ...logBase, ...a }])}
        onConcluded={onConcluded}
        onDone={(o) => onDone({ problem: o.problem, firstTry: o.firstTry, correct: o.correct, mistake: o.problem && o.wrong !== undefined ? { item, state: o.wrong } : undefined })}
      />
    );
  }
  return <ProblemView item={item} mode={mode} combo={combo} game={game} logBase={logBase} onDone={onDone} onConcluded={onConcluded} headingRef={headingRef} stepStart={stepStart} />;
}

/**
 * The start of a lesson: Lux says what it is about and walks through the first idea – the
 * title, then the text a sentence or two at a time, then the nudge to try the visual. The
 * text is all there from the start (nobody has to wait for him) and lights up as he speaks.
 */
function IntroView({ item, step: s, meta, headingRef, onFinish }: { item: PlayItem; step: Extract<Step, { kind: 'explain' }>; meta?: LessonMeta; headingRef: React.RefObject<HTMLHeadingElement | null>; onFinish(): void }) {
  const app = useApp();
  const { t, settings } = app;
  const locale = lessonLocale(app, item);
  const reduce = prefersReducedMotion(settings);
  const speaking = useSpeaking();
  const titles = lessonTitles(app, item);
  const topic = app.lib?.catalog.topics.find((tp) => tp.id === item.topicId);
  const title = s.title ?? titles.lesson ?? '';
  const interactive = !!s.visual?.interactive;
  /** How far the learner has played with the visual (rewards on first touch and when it is complete). */
  const [played, setPlayed] = useState<'none' | 'some' | 'done'>('none');
  const playedRef = useRef(played);
  playedRef.current = played;
  const [spark, setSpark] = useState(0);
  const [luxOpen, setLuxOpen] = useState(false);
  // The very first lesson: Lux says who he is before anything else.
  const [first] = useState(() => !settings.seenTips.includes('hello'));
  useEffect(() => {
    if (first) app.updateSettings({ seenTips: [...settings.seenTips, 'hello'] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lines = useMemo(() => beats(s.body), [s.body]);
  const head = first ? 2 : 1;
  const narration = preferredLocale([locale]);
  const script = useMemo(() => [
    ...(first ? [translate(narration, 'guide.intro')] : []),
    translate(narration, 'guide.hello', { title }), ...lines,
    ...(interactive ? [translate(narration, 'intro.try')] : []),
  ], [first, title, lines, interactive, narration]);
  const tryAt = interactive ? script.length - 1 : -1;
  const guide = useGuide(script, { locale, voice: settings.voice && !luxOpen, reduce, skip: (i) => i === tryAt && playedRef.current !== 'none' });
  const observation = useRef('');
  const lux = useLux(() => ({ ...buildExplainContext([s.title, s.body].filter(Boolean).join('\n'), { locale, ...titles }), observation: observation.current || undefined }));

  const onPlay = ({ moves, solved }: { moves: number; solved: boolean }) => {
    if (solved && played !== 'done') {
      setPlayed('done');
      setSpark((n) => n + 1);
      play(settings.sound, 'achievement');
      vibrate(settings.haptics, [15, 40, 25]);
      // done playing is the cue to move on: Lux says so instead of finishing his walk-through
      guide.finish();
      if (settings.voice) speak(translate(narration, 'intro.done'), { locale, auto: true });
    } else if (played === 'none') {
      setPlayed('some');
      setSpark((n) => n + 1);
      play(settings.sound, 'reveal');
      vibrate(settings.haptics, 12);
    } else play(settings.sound, 'pop', moves);
  };
  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay, ease: EASE } });
  const mood: LuxMood = speaking ? 'talk' : played === 'done' ? 'cheer' : guide.done ? 'happy' : 'wave';
  const bubble = first && guide.at === 0 ? script[0] : null;
  return (
    <>
      <Stage reduce={reduce}>
        <header className="intro-hero" style={topicVars(topic?.color)}>
          {meta?.part && <motion.p className="intro-chip" {...rise(0.05)}>{meta.part}</motion.p>}
          <motion.h1 ref={headingRef} tabIndex={-1} className={`intro-title ${guide.lit >= head ? 'lit' : ''}`} {...(reduce ? {} : { initial: { opacity: 0, y: 18, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { type: 'spring', stiffness: 260, damping: 20, delay: 0.1 } })}>
            {title}
          </motion.h1>
          {meta && <motion.p className="intro-meta" {...rise(0.2)}>{[meta.minutes ? t('intro.minutes', { n: meta.minutes }) : null, t('intro.problems', { n: meta.problems })].filter(Boolean).join(' · ')}</motion.p>}
        </header>
        <motion.section className={`guide ${speaking ? 'speaking' : ''}`} aria-label={t('lux.role')} {...rise(0.28)}>
          <div className="guide-who">
            <Lux mood={mood} size={64} still={reduce} />
            <div className="guide-id">
              <strong>Lux</strong>
              <span className="guide-wave" aria-hidden="true"><i /><i /><i /><i /></span>
            </div>
            <div className="guide-tools">
              <button type="button" className="tool-chip" onClick={() => (speaking ? (stopSpeaking(), guide.finish()) : guide.replay(0))} aria-label={t(speaking ? 'guide.stop' : 'guide.replay')} title={t(speaking ? 'guide.stop' : 'guide.replay')}>
                <Icon name={speaking ? 'stop' : 'volume'} size={15} />
              </button>
              <button type="button" className="tool-chip" onClick={() => { stopSpeaking(); setLuxOpen(true); }} aria-label={t('lux.ask')}>
                <Icon name="chat" size={15} /> <span aria-hidden="true">{t('guide.ask')}</span>
              </button>
            </div>
          </div>
          <div className="guide-bubble">
            <AnimatePresence initial={false}>
              {bubble && <motion.p key="hi" className="guide-beat lit hi" exit={reduce ? undefined : { opacity: 0, height: 0, marginBottom: 0 }}>{bubble}</motion.p>}
            </AnimatePresence>
            {lines.map((line, i) => (
              <Markdown key={i} text={line} className={`explain-body guide-beat ${guide.lit > head + i ? 'lit' : ''} ${guide.at === head + i && !guide.done ? 'now' : ''}`} />
            ))}
          </div>
        </motion.section>
        {s.visual && (
          <motion.div className="intro-play" {...rise(0.4)}>
            {interactive && !(s.watch?.length && played !== 'none') && (
              <div className={`intro-nudge ${played}`} role="status">
                {played === 'none' ? <><Icon name="nudge" size={15} /> {t('intro.try')}</>
                  : played === 'done' ? t('intro.done') : t('intro.played')}
              </div>
            )}
            <Visual watch={s.watch} widget={s.visual.widget} params={s.visual.params} locale={locale} alt={s.visual.alt} interactive={s.visual.interactive} onChange={(info) => { observation.current = info.description; onPlay(info); }} />
            {spark > 0 && !reduce && <Burst key={spark} color={topic?.color} power={played === 'done' ? 3 : 1} seed={spark} x="50%" y="40%" />}
          </motion.div>
        )}
      </Stage>
      <Footer state="idle" onEnter={luxOpen ? undefined : onFinish}>
        <div className="foot-actions">
          <button className="btn grow primary intro-go" onClick={onFinish} autoFocus>
            {t('intro.go')} <Icon name="arrow" size={18} className="arrow" />
          </button>
        </div>
      </Footer>
      <LuxChat open={luxOpen} onClose={() => setLuxOpen(false)} lux={lux} status="explain" reduce={reduce} />
    </>
  );
}

function ProblemView({
  item,
  mode,
  combo,
  game,
  logBase,
  onDone,
  onConcluded,
  headingRef,
  stepStart,
}: {
  item: PlayItem;
  mode: PlayerMode;
  combo: number;
  game?: GameInfo;
  logBase: LogBase;
  onDone(o: Outcome & { rating?: 1 | 2 | 3 | 4 }): void;
  onConcluded(): void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  stepStart: React.RefObject<number>;
}) {
  const app = useApp();
  const { t, settings, lib, progress, today } = app;
  const locale = lessonLocale(app, item);
  const placement = mode.kind === 'placement';
  const reduce = prefersReducedMotion(settings);
  const rp: ResolvedProblem | null = useMemo(() => {
    try {
      return resolveProblem(item.step as ProblemStep, item.seed, locale);
    } catch {
      return null;
    }
  }, [item, locale]);
  const revisit = item.revisit;
  const [state, setState] = useState<unknown>(() => {
    if (!rp) return null;
    if (revisit && !(rp.widget.validateState?.(revisit.state, rp.params) ?? []).length) return revisit.state;
    return initialState(rp);
  });
  const [phase, setPhase] = useState<Phase>(() => (revisit && rp ? 'wrong' : 'answering'));
  const [attemptNo, setAttemptNo] = useState(revisit ? 2 : 1);
  const [hints, setHints] = useState(0);
  const [shownHint, setShownHint] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(() => {
    if (!revisit || !rp) return null;
    try {
      return checkProblem(rp, state).feedback?.text ?? null;
    } catch {
      return null;
    }
  });
  const [anim, setAnim] = useState<'' | 'shake'>('');
  const [liveText, setLiveText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [xpFloat, setXpFloat] = useState<number | null>(null);
  /** Reward on a right answer: burst size grows with the streak; a banner at streak milestones. */
  const [party, setParty] = useState<{ power: number; milestone: number | null } | null>(null);
  const firstTry = useRef(true);
  const lastTick = useRef(0);
  const lastCheck = useRef(Date.now());
  const [praise] = useState(() => t('player.correctAlt'));
  const [luxOpen, setLuxOpen] = useState(false);
  const [luxAuto, setLuxAuto] = useState<{ intent: LuxOpener; key: string } | null>(null);
  /** Lux was asked for help before the task was solved (counts like a hint, allows more attempts). */
  const helped = useRef(!!revisit);
  /** The first wrong answer of this step, to revisit it with Lux at the end. */
  const firstWrong = useRef<unknown>(undefined);
  const examples = useMemo(() => item.support && rp ? workedExamples(rp) : [], [item, rp]);
  const [practice, setPractice] = useState<ResolvedProblem | null>(null);
  const returned = useRef(false);
  useEffect(() => {
    if (!practice && returned.current) headingRef.current?.focus();
  }, [practice, headingRef]);
  const moved = useRef(false);
  const example = useRef<ResolvedProblem | undefined>(undefined);
  const aidObservation = useRef('');
  const observation = useRef('');
  const lux = useLux(() => {
    const current = luxAuto?.intent === 'example' ? example.current : undefined;
    const context = buildTutorContext(rp!, state, { status: TUTOR_STATUS[phase], attempts: attemptNo, hintsShown: hints, ...lessonTitles(app, item) });
    return {
      ...context,
      lessonNote: lessonNote(item.support?.idea),
      observation: aidObservation.current || observation.current ||
        (moved.current && phase === 'answering' && rp && ['fraction', 'pixels', 'sim', 'graph', 'chart', 'numberline', 'balance', 'slider'].includes(rp.widget.kind)
          ? rp.widget.describe(state, rp.params, locale).slice(0, 550) : undefined),
      example: current && [current.body, current.prompt, current.explanation].filter(Boolean).join(' ').slice(0, 550),
    };
  }, { revisit: !!revisit });
  /** The first problem a learner ever sees: Lux says once that he is there to help. */
  const [coach, setCoach] = useState(() => mode.kind === 'lesson' && !revisit && !settings.seenTips.includes('help'));
  useEffect(() => {
    if (!coach) return;
    app.updateSettings({ seenTips: [...settings.seenTips, 'help'] });
    const line = t('coach.help');
    const id = setTimeout(() => { if (settings.voice) speak(line, { locale, auto: true }); }, 700);
    const off = setTimeout(() => setCoach(false), 9000);
    return () => { clearTimeout(id); clearTimeout(off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!rp || state === null) return;
    const id = setTimeout(() => setLiveText(rp.widget.describe(state, rp.params, locale)), 700);
    return () => clearTimeout(id);
  }, [state, rp, locale]);

  // Revisiting a mistake: Lux opens right away and first asks how the learner got there.
  useEffect(() => {
    if (!revisit || !rp) return;
    const id = setTimeout(() => {
      setLuxAuto({ intent: 'ask-reasoning', key: 'revisit' });
      setLuxOpen(true);
    }, reduce ? 0 : 450);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!anim) return;
    const id = setTimeout(() => setAnim(''), 600);
    return () => clearTimeout(id);
  }, [anim]);

  // End-to-end test builds only (VITE_LUMEN_E2E=1, stripped elsewhere): fill in the reference solution.
  useEffect(() => {
    if (import.meta.env.VITE_LUMEN_E2E !== '1' || !rp) return;
    const w = window as { __lumenSolve?: () => boolean };
    w.__lumenSolve = () => {
      const sol = referenceSolve(rp);
      if (sol) setState(sol.state);
      return !!sol;
    };
    return () => { delete w.__lumenSolve; };
  }, [rp]);

  // Games end by themselves: the result is heard at once, without a button.
  const auto = !!rp?.widget.outcome && !(item.step as ProblemStep).check;
  const over = auto && phase === 'answering' ? rp!.widget.outcome!(state, rp!.params) : null;
  const checkNow = useRef<() => void>(() => {});
  useEffect(() => {
    if (!over) return;
    const id = setTimeout(() => checkNow.current(), reduce ? 250 : 650);
    return () => clearTimeout(id);
  }, [over, state, reduce]);
  /** A game without an end of its own (or a long fight): the way out is on offer after a while. */
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => setLate(true), 50_000);
    return () => clearTimeout(id);
  }, [auto, attemptNo]);

  if (!rp) return <main className="lesson-stage"><p role="alert">Diese Aufgabe konnte nicht geladen werden ({item.step.id}).</p></main>;
  const View = VIEWS[rp.widget.kind];
  // Estimates introduce a scale. Preserve the learner's mark for comparison without a scored attempt.
  const prediction = mode.kind === 'lesson' && !revisit && !game && rp.widget.kind === 'estimate';
  const answered = isAnswered(rp, state);
  const editable = phase === 'answering';
  const difficulty = (item.step as ProblemStep).difficulty ?? 1;
  const earnsXp = (mode.kind === 'lesson' && !mode.sample && !!item.conceptId && progress.lastCompleted[item.conceptId] !== today) || mode.kind === 'daily';
  // With Lux at your side you get a few more tries before the solution is shown; a game goes on while there are hearts.
  const maxAttempts = game ? Infinity : helped.current ? 4 : auto ? 3 : 2;
  const assisted = hints + (helped.current ? 1 : 0);

  const dispatch = (a: unknown) => {
    if (!editable || over) return;
    moved.current = true;
    aidObservation.current = '';
    // every move ticks softly (a dragged slider ticks like a dial, not like a machine gun)
    const now = Date.now();
    if (now - lastTick.current > 80) {
      lastTick.current = now;
      play(settings.sound, 'tap');
    }
    setState((s: unknown) => rp.widget.applyAction(s, a, rp.params));
  };

  const log = (extra: { correct: boolean; final: boolean; revealed?: boolean }) => {
    const now = Date.now();
    app.addEvents([{ type: 'attempt', ...logBase, problem: true, attemptNo, hintsUsed: assisted, durationMs: now - lastCheck.current, difficulty, state, ...extra }]);
    lastCheck.current = now;
  };

  const reveal = (text: string | null) => {
    const sol = referenceSolve(rp);
    if (sol) setState(sol.state);
    setFeedback(text);
    setPhase('revealed');
    onConcluded();
  };

  const check = () => {
    if ((!answered && !over) || !editable) return;
    if (prediction) {
      app.addEvents([{ type: 'attempt', ...logBase, problem: false, correct: true, final: true, attemptNo: 1, hintsUsed: 0, durationMs: Date.now() - stepStart.current, difficulty: 1 }]);
      setPhase('revealed');
      onConcluded();
      play(settings.sound, 'reveal');
      return;
    }
    const res = checkProblem(rp, state);
    if (placement) {
      log({ correct: res.correct, final: true });
      onDone({ problem: true, firstTry: res.correct, correct: res.correct });
      return;
    }
    if (res.correct) {
      log({ correct: true, final: true });
      setPhase('correct');
      onConcluded();
      if (earnsXp && firstTry.current) setXpFloat(difficulty);
      if (rp.widget.kind === 'teach') setTimeout(() => openLux('teach-feedback'), reduce ? 0 : 900);
      const run = firstTry.current && assisted === 0 ? combo + 1 : 0;
      play(settings.sound, 'correct', run);
      const milestone = run === 3 || run === 5 || run === 10 || (run > 10 && run % 5 === 0) ? run : null;
      if (!reduce) {
        setParty({ power: 1 + Math.min(run, 10) / 3, milestone });
        if (milestone) setTimeout(() => setParty((p) => (p ? { ...p, milestone: null } : p)), 1600);
      }
      if (milestone) {
        setTimeout(() => play(settings.sound, 'streak'), 220);
        vibrate(settings.haptics, [15, 40, 15, 40, 25]);
      } else vibrate(settings.haptics, 15);
      return;
    }
    firstTry.current = false;
    game?.onMiss();
    if (firstWrong.current === undefined && !revisit) firstWrong.current = state;
    setAnim('shake');
    play(settings.sound, 'wrong');
    vibrate(settings.haptics, [30, 40, 30]);
    if (attemptNo < maxAttempts) {
      log({ correct: false, final: false });
      let text = res.feedback?.text;
      if (!text && rp.hints[hints]) {
        text = rp.hints[hints];
        setHints((h) => h + 1);
      }
      setFeedback(text ?? null);
      setPhase('wrong');
      return;
    }
    log({ correct: false, final: true, revealed: true });
    reveal(res.feedback?.text ?? null);
  };

  checkNow.current = check;

  const retry = () => {
    // a game is set up again; an answer stays as it was, to be corrected
    if (auto) setState(initialState(rp));
    setPhase('answering');
    setAttemptNo((a) => a + 1);
  };

  const openLux = (intent: LuxOpener | null) => {
    setCoach(false);
    if (phase === 'answering' || phase === 'wrong') helped.current = true;
    setLuxAuto(intent ? { intent, key: `${phase}-${attemptNo}-${intent}-${example.current?.seed ?? 0}-${aidObservation.current}` } : null);
    setLuxOpen(true);
  };

  const giveUp = () => {
    if (phase === 'answering') {
      firstTry.current = false;
      game?.onMiss();
      if (firstWrong.current === undefined && !revisit) firstWrong.current = state;
    }
    log({ correct: false, final: true, revealed: true });
    reveal(null);
  };

  const next = () => {
    if (prediction) return onDone({ problem: false, correct: true, firstTry: true });
    const correct = phase === 'correct';
    let rating: 1 | 2 | 3 | 4 | undefined;
    if (item.itemId) {
      rating = deriveRating({ correct, revealed: phase === 'revealed', hintsUsed: assisted, attemptNo, durationMs: Date.now() - stepStart.current });
      app.addEvents([{ type: 'review', itemId: item.itemId, rating, seed: item.seed }]);
    }
    const mistake = firstWrong.current !== undefined && !placement ? { item, state: firstWrong.current } : undefined;
    onDone({ problem: true, firstTry: correct && firstTry.current && assisted === 0, correct, rating, mistake });
  };

  const showHint = () => {
    if (hints >= Math.min(2, rp.hints.length)) return;
    play(settings.sound, 'hint');
    setShownHint(rp.hints[hints]);
    setHints(hints + 1);
  };

  const report = async () => {
    const r = await reportProblem({ stepId: item.step.id, seed: item.seed, state, describe: rp.widget.describe(state, rp.params, locale), contentVersion: lib?.manifest.version ?? '' });
    if (r === 'copied') {
      setToast(t('report.copied'));
      setTimeout(() => setToast(null), 3000);
    }
  };

  const promptId = `prompt-${item.key.replace(/[^a-z0-9]/gi, '')}`;
  const hintsLeft = !placement && phase === 'answering' && hints < Math.min(2, rp.hints.length);
  const footState = phase === 'answering' || prediction ? 'idle' : phase;
  const primary = phase === 'answering' ? check : phase === 'wrong' ? retry : next;
  const streakNow = phase === 'correct' && firstTry.current && assisted === 0 ? combo + 1 : 0;
  const title = phase === 'correct' ? (streakNow >= 10 ? t('player.streak10', { n: streakNow }) : streakNow >= 5 ? t('player.streak5', { n: streakNow }) : streakNow >= 3 ? t('player.streak3', { n: streakNow }) : praise) : phase === 'wrong' ? (revisit && attemptNo === 2 ? t('mistakes.earlier') : t('player.wrong')) : t('player.solution');
  // a choice or a number is changed by tapping again; only what is built up in several moves gets a "start over"
  const canReset = !['choice', 'numeric'].includes(rp.widget.kind);
  // Lux looks over the feedback panel: wild on a streak, glad after a hit, wincing after a miss
  const peekMood: LuxMood | null = luxOpen || prediction ? null : phase === 'correct' ? (streakNow >= 3 ? 'party' : firstTry.current ? 'cheer' : 'love') : phase === 'wrong' ? 'oops' : phase === 'revealed' ? 'think' : null;

  if (practice) return <Practice key={practice.seed} problem={practice} note={lessonNote(item.support?.idea)}
    onBack={() => { returned.current = true; setPractice(null); example.current = undefined; aidObservation.current = ''; }}
    onAnother={examples.length > 1 ? () => setPractice(examples[(examples.indexOf(practice) + 1) % examples.length]) : undefined} />;

  return (
    <>
      <Stage reduce={reduce}>
        {game && <span className="step-chip game"><Icon name="game" size={13} /> {t('game.round', { n: game.round, total: game.rounds })}</span>}
        {(revisit || mode.kind === 'review' || mode.kind === 'daily') && <span className="step-chip"><Icon name={revisit ? 'reset' : mode.kind === 'daily' ? 'puzzle' : 'review'} size={13} /> {revisit ? t('mistakes.chip') : mode.kind === 'review' ? t('player.reviewChip') : t('daily.title')}</span>}
        {prediction && <span className="step-chip"><Icon name="eye" size={14} /> {t('player.predict')}</span>}
        {item.support && <LearningAid returned={returned.current} onPractice={setPractice} support={item.support} examples={examples} locale={locale}
          onObservation={(text) => { aidObservation.current = text; }}
          onExample={(value) => { example.current = value; }}
          ask={() => openLux(example.current ? 'example' : 'explain-task')} />}
        {rp.body && <Markdown text={rp.body} className="context" />}
        {rp.visual && <Visual key={`${rp.step.id ?? ''}-${rp.seed}`} widget={rp.visual.widget} params={rp.visual.params} locale={locale} alt={rp.visual.alt} interactive={rp.visual.interactive} onChange={(info) => { observation.current = info.description; }} />}
        <h1 ref={headingRef} tabIndex={-1} id={promptId} className="prompt">
          {inline(rp.prompt, 'p')}
        </h1>
        {placement && <p className="small muted">{t('player.placementNote')}</p>}
        <div className={`widget-area ${reduce ? '' : anim}`}>
          {View ? (
            <View
              params={rp.params}
              state={state}
              dispatch={dispatch}
              readOnly={!editable}
              locale={locale}
              result={prediction ? null : phase === 'correct' || phase === 'revealed' ? 'ok' : phase === 'wrong' ? 'bad' : null}
              answer={phase === 'correct' || phase === 'revealed' ? rp.answer : undefined}
              labelledBy={promptId}
              onSubmit={primary}
            />
          ) : (
            <p role="alert">Widget {rp.widget.kind} has no UI.</p>
          )}
        </div>
        <AnimatePresence>
          {shownHint && phase === 'answering' && (
            <motion.div className="hint-card" role="status" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
              <span className="ico"><Icon name="bulb" size={17} /></span>
              <div>
                <strong>{t('player.hintN', { n: hints })}</strong>
                <Markdown text={shownHint} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="sr-only" aria-live="polite">{liveText}</div>
      </Stage>
      {phase === 'correct' && party && (
        <div className="party" aria-hidden="true">
          <Burst key={`b-${attemptNo}`} color={lib?.catalog.topics.find((tp) => tp.id === item.topicId)?.color} power={party.power} x="50%" y="100%" seed={attemptNo + combo} />
        </div>
      )}
      <Glow on={phase === 'correct' && !!party} />
      <LuxPop pop={party?.milestone ? { key: `combo-${party.milestone}`, text: t('player.streakBanner', { n: party.milestone }), mood: 'party', heat: party.milestone >= 10 ? 3 : party.milestone >= 5 ? 2 : 1 } : null} reduce={reduce} />
      <AnimatePresence>
        {xpFloat !== null && !reduce && (
          <motion.div key="xp" className="xp-float" style={{ left: 'calc(50% - 34px)', bottom: 150 }} initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: [0, 1, 1, 0], y: -50, scale: 1 }} transition={{ duration: 1.2, ease: 'easeOut' }} onAnimationComplete={() => setXpFloat(null)} aria-hidden="true">
            +{xpFloat} XP
          </motion.div>
        )}
      </AnimatePresence>
      <Footer state={footState} onEnter={luxOpen ? undefined : phase === 'answering' ? (answered ? check : undefined) : primary} peek={!placement && <LuxPeek mood={peekMood} reduce={reduce} />}>
        <div role="status" aria-live="assertive">
          <AnimatePresence mode="wait" initial={false}>
            {phase !== 'answering' && (
              <motion.div key={phase} className="foot-feedback" initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE }}>
                <motion.span className="badge-ico" aria-hidden="true" initial={reduce ? false : { scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 520, damping: 18, delay: 0.05 }}>
                  <Icon name={phase === 'correct' ? 'check' : phase === 'wrong' ? 'close' : 'info'} size={19} strokeWidth={2.8} />
                </motion.span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="title">{prediction ? t('player.comparison') : title}</div>
                  <div className="text">
                    {phase === 'wrong' && feedback && <Markdown text={feedback} />}
                    {phase === 'revealed' && feedback && <p>{feedback}</p>}
                    {(phase === 'correct' || phase === 'revealed') && rp.explanation && <Markdown text={rp.explanation} />}
                    {phase === 'revealed' && !prediction && <p className="small faint">{t('player.solutionShown')}</p>}
                  </div>
                  {phase === 'wrong' && examples.length > 0 && (
                    <button className="lux-cta quiet" onClick={() => { retry(); setPractice(examples[0]); }}>{t('player.practice')}</button>
                  )}
                  {phase === 'wrong' && (
                    <button type="button" className="lux-cta" onClick={() => openLux('ask-reasoning')}>
                      <Lux mood="oops" size={28} still={reduce} /> {t('lux.walk')}
                    </button>
                  )}
                  {(phase === 'correct' || phase === 'revealed') && (
                    <div className="ff-more">
                      <button type="button" className="lux-cta quiet" onClick={() => openLux(rp.widget.kind === 'teach' ? 'teach-feedback' : 'why-right')}>
                        <Lux mood={phase === 'correct' ? 'happy' : 'idle'} size={24} still={reduce} /> {t(rp.widget.kind === 'teach' ? 'lux.teachFeedback' : 'lux.why')}
                      </button>
                      <button type="button" className="ff-report" onClick={report} aria-label={t('player.report')} title={t('player.report')}>
                        <Icon name="flag" size={16} />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {toast && <Note tone="ok" role="status" style={{ marginBottom: 12 }}>{toast}</Note>}
        </div>
        <div className="foot-actions">
          {phase === 'answering' && !placement && (
            <div className={`foot-tools ${canReset ? '' : 'lux-first'}`}>
              <AnimatePresence>
                {coach && !luxOpen && (
                  <motion.p key="coach" className="coach-tip" role="note" initial={reduce ? false : { opacity: 0, y: 8, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: 'spring', stiffness: 420, damping: 24, delay: 0.5 }}>{t('coach.help')}</motion.p>
                )}
              </AnimatePresence>
              {canReset && (
                <button className="tool-btn icon" onClick={() => { setState(initialState(rp)); setShownHint(null); }} aria-label={t('player.reset')} title={t('player.reset')}>
                  <Icon name="reset" size={19} />
                </button>
              )}
              <LuxButton onClick={() => openLux(null)} label={t('lux.ask')} reduce={reduce} badge={attemptNo > 1 && !lux.used} />
              {!prediction && <button className="tool-btn" onClick={showHint} disabled={!hintsLeft} aria-label={hintsLeft ? t('player.hint') : t('player.noMoreHints')} title={t('player.hint')}>
                <Icon name="bulb" size={18} /> <span className="tb-label">{t('player.hint')}</span>
              </button>}
            </div>
          )}
          {(phase === 'wrong' || (auto && phase === 'answering' && !placement && (attemptNo > 1 || hints > 0 || late))) && (
            <button className="btn quiet" onClick={giveUp}>{t('player.showSolution')}</button>
          )}
          {!(auto && phase === 'answering') && <button
            className={`btn grow ${phase === 'correct' ? 'ok' : 'primary'}`}
            onClick={primary}
            disabled={phase === 'answering' && !answered}
            autoFocus={phase !== 'answering'}
          >
            {phase === 'answering' ? t(prediction ? 'player.compare' : 'player.check') : phase === 'wrong' ? t('player.retry') : t('player.continue')}
          </button>}
        </div>
      </Footer>
      {!placement && (
        <LuxChat
          open={luxOpen}
          onClose={() => setLuxOpen(false)}
          lux={lux}
          status={TUTOR_STATUS[phase]}
          autoIntent={luxAuto?.intent}
          autoKey={luxAuto?.key}
          action={phase === 'wrong' ? { label: t('lux.retry'), onClick: () => { setLuxOpen(false); retry(); } } : phase === 'answering' ? { label: t('lux.back'), onClick: () => setLuxOpen(false) } : null}
          reduce={reduce}
        />
      )}
    </>
  );
}

interface Snapshot {
  level: number;
  xp: number;
  unlocked: Set<string>;
  minutes: number;
  streakDone: boolean;
  completed: Set<string>;
}

function snapshot(app: ReturnType<typeof useApp>): Snapshot {
  const catalog = app.lib?.catalog ?? null;
  return {
    level: levelInfo(app.progress.xpTotal).level,
    xp: app.progress.xpTotal,
    unlocked: new Set(deriveAchievements(app.events, catalog, app.progress).filter((a) => a.unlocked).map((a) => a.def.id)),
    minutes: app.progress.minutesToday,
    streakDone: app.progress.streak.todayDone,
    completed: new Set(app.progress.completedConcepts),
  };
}

function Complete({ mode, outcomes, xpGained, placementResult, durationMs, topicId, before, onReviewMistakes, onReplay }: { mode: PlayerMode; outcomes: Outcome[]; xpGained: number; placementResult: { topic: string; unit?: string } | null; durationMs: number; topicId?: string; before: Snapshot; onReviewMistakes(): void; onReplay(): void }) {
  const app = useApp();
  const { t, lib, progress, settings } = app;
  const reduce = prefersReducedMotion(settings);
  const de = settings.locale.startsWith('de');
  const problems = outcomes.filter((o) => o.problem);
  const acc = problems.length ? Math.round((100 * problems.filter((o) => o.firstTry).length) / problems.length) : 100;
  const perfect = problems.length > 0 && acc === 100;
  const minutes = Math.max(1, Math.round(durationMs / 60000));
  const topic = lib?.catalog.topics.find((tp) => tp.id === topicId);
  const after = useMemo(() => snapshot(app), [app.events]); // eslint-disable-line react-hooks/exhaustive-deps
  const lvl = levelInfo(progress.xpTotal);
  const levelUp = lvl.level > before.level;
  const newBadges = useMemo(() => deriveAchievements(app.events, lib?.catalog ?? null, progress).filter((a) => a.unlocked && !before.unlocked.has(a.def.id)), [app.events]); // eslint-disable-line react-hooks/exhaustive-deps
  const goalNow = before.minutes < settings.dailyGoal && after.minutes >= settings.dailyGoal;
  const dailyOk = mode.kind === 'daily' && outcomes.some((o) => o.correct);
  const sessionMistakes = outcomes.filter((o) => o.mistake).length;
  const topicConcepts = topic ? topic.units.flatMap((u) => u.concepts) : [];
  const courseDone = topicConcepts.length > 0 && topicConcepts.every((c) => progress.completedConcepts.has(c));
  const courseOpen = topicId && courseDone ? openMistakes(app.events, { topicId }).length : 0;
  const courseJustDone = courseDone && !topicConcepts.every((c) => before.completed.has(c));
  const streakExtended = !before.streakDone && progress.streak.todayDone;
  /** The first session that counts today opens with the streak celebration; the summary follows. */
  const [partyOver, setPartyOver] = useState(false);
  const showParty = streakExtended && !partyOver && mode.kind !== 'placement';
  const { active: socialActive, conn } = useSocial();

  // Milestones only the app can see (it has the course catalogue) go to the friends' feed.
  useEffect(() => {
    if (!socialActive || !conn) return;
    if (courseJustDone && topicId) void social.post(conn, 'course', topicId).catch(() => {});
    for (const b of newBadges) void social.post(conn, 'badge', b.def.id).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (showParty) return;
    const timers: number[] = [];
    if (settings.voice && mode.kind !== 'placement') timers.push(window.setTimeout(() => speak(luxLine, { locale: settings.locale, auto: true }), 900));
    if (levelUp) timers.push(window.setTimeout(() => play(settings.sound, 'levelUp'), 700));
    else if (newBadges.length) timers.push(window.setTimeout(() => play(settings.sound, 'achievement'), 900));
    return () => timers.forEach(clearTimeout);
  }, [showParty]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => stopSpeaking, []);

  let nextConcept: string | null = null;
  let bonusConcept: string | null = null;
  let conceptTitle = '';
  let lessonDepth: 1 | 2 | 3 = 1;
  if (mode.kind === 'lesson' && lib) {
    const meta = lib.catalog.concepts[mode.conceptId];
    conceptTitle = lessonName(meta, t);
    lessonDepth = depthOfLesson(meta);
    ({ next: nextConcept, bonus: bonusConcept } = nextAfter(lib.catalog, topic, mode.conceptId, progress.completedConcepts, settings.depth));
  }
  const bonusMeta = bonusConcept ? lib?.catalog.concepts[bonusConcept] : null;
  const bonusDepth = depthOfLesson(bonusMeta);
  const title = mode.kind === 'lesson' && lib?.catalog.concepts[mode.conceptId]?.mode === 'game' ? t('game.won') : mode.kind === 'lesson' ? (perfect ? t('complete.perfect') : t('complete.title')) : mode.kind === 'review' ? t('complete.review') : mode.kind === 'daily' ? (dailyOk ? t('daily.doneTitle') : t('daily.title')) : t('complete.placement');
  const recTopic = placementResult && lib?.catalog.topics.find((tp) => tp.id === placementResult.topic);
  const recUnit = recTopic && placementResult?.unit ? recTopic.units.find((u) => u.id === placementResult.unit) : null;
  const lessonMode = mode.kind === 'lesson' ? lib?.catalog.concepts[mode.conceptId]?.mode : undefined;
  const stars = lessonMode === 'game' ? starsFor(problems.length, problems.filter((o) => o.firstTry).length) : 0;
  const courseBefore = topicConcepts.filter((c) => before.completed.has(c)).length;
  const courseNow = topicConcepts.filter((c) => progress.completedConcepts.has(c)).length;
  const [luxLine] = useState(() => (mode.kind === 'lesson' ? (perfect ? t('complete.luxPerfect') : acc >= 60 ? t('complete.luxGood') : t('complete.luxKeep')) : mode.kind === 'daily' ? t('complete.luxDaily') : t('complete.luxReview')));
  const luxMood: LuxMood = perfect || levelUp || courseJustDone ? 'party' : acc >= 60 ? 'cheer' : 'happy';
  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.4, delay, ease: EASE } });
  // What this session won beyond its three numbers, one quiet line each. The streak had its own
  // screen a moment ago, daily quests fill up on the home screen, "no mistakes" is the headline.
  const wins = [
    levelUp && mode.kind !== 'placement' ? { key: 'level', level: lvl.level, title: t('level.up', { n: lvl.level }), sub: t('level.toNext', { xp: lvl.span - lvl.inLevel, n: lvl.level + 1 }) } : null,
    courseJustDone ? { key: 'course', icon: 'trophy', title: t('complete.chipCourse') } : null,
    mode.kind === 'lesson' && lessonDepth > 1 ? { key: 'depth', icon: lessonDepth === 3 ? 'trophy' : 'layers', title: t(lessonDepth === 3 ? 'depth.chip3' : 'depth.chip2') } : null,
    ...newBadges.map((b) => ({ key: b.def.id, icon: b.def.icon, tier: TIER_COLORS[b.def.tier], title: de ? b.def.title.de : b.def.title.en, sub: t('badges.new') })),
    goalNow ? { key: 'goal', icon: 'target', title: t('complete.chipGoal') } : null,
  ].filter(Boolean) as { key: string; icon?: string; level?: number; tier?: string; title: string; sub?: string }[];

  if (showParty) return <StreakParty onContinue={() => setPartyOver(true)} />;

  return (
    <main className="complete" id="main" style={topicVars(topic?.color)}>
      <Confetti reduce={reduce} color={topic?.color} />
      <div className="complete-inner">
        {mode.kind === 'placement' ? (
          <div className="complete-lux"><Lux mood="cheer" size={116} still={reduce} /></div>
        ) : (
          <div className="complete-lux rays">
            <LuxSay mood={luxMood} size={112} still={reduce} className="stacked">{luxLine}</LuxSay>
          </div>
        )}
        {stars > 0 && <div className="complete-stars"><Stars n={stars} size={54} show /></div>}
        <motion.div {...rise(0.15)}>
          {topic && <p className="eyebrow">{mode.kind === 'daily' ? t('daily.title') : topic.title}</p>}
          <h1 className="page-title" style={{ marginTop: 8 }}>{title}</h1>
          {conceptTitle && <p className="lead" style={{ margin: '6px 0 0' }}>{conceptTitle}</p>}
          {mode.kind === 'daily' && <p className="lead" style={{ margin: '6px 0 0' }}>{t('daily.tomorrow')}</p>}
        </motion.div>
        {mode.kind === 'lesson' && topicConcepts.length > 1 && lessonDepth === 1 && (
          <motion.div className="course-step" {...rise(0.22)}>
            <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={topicConcepts.length} aria-valuenow={courseNow} aria-label={t('complete.courseStep', { n: courseNow, total: topicConcepts.length })}>
              <motion.div initial={reduce ? false : { width: `${(100 * courseBefore) / topicConcepts.length}%` }} animate={{ width: `${(100 * courseNow) / topicConcepts.length}%` }} transition={{ duration: 0.9, delay: 0.5, ease: EASE }} />
            </div>
            <span className="small faint tnum">{t('complete.courseStep', { n: courseNow, total: topicConcepts.length })}</span>
          </motion.div>
        )}
        {recTopic ? (
          <motion.p className="card accent" style={{ margin: '20px 0 0', textAlign: 'left' }} {...rise(0.3)}>{t('complete.recommend', { topic: `${recTopic.title}${recUnit ? ` – ${recUnit.title}` : ''}` })}</motion.p>
        ) : (
          <motion.div className="result-grid" role="list" {...rise(0.3)}>
            <div className="result xp" role="listitem"><span className="v"><CountUp to={xpGained} reduce={reduce} prefix="+" /></span><span className="l">XP</span></div>
            <div className="result" role="listitem"><span className="v"><CountUp to={acc} reduce={reduce} />%</span><span className="l">{t('complete.accuracyShort')}</span></div>
            <div className="result" role="listitem"><span className="v">{minutes}′</span><span className="l">{t('complete.time')}</span></div>
          </motion.div>
        )}
        {mode.kind !== 'placement' && (sessionMistakes > 0 || courseOpen > 0) && (
          <motion.section className="lux-review" {...rise(0.36)}>
            <Lux mood={sessionMistakes > 0 ? 'idle' : 'happy'} size={52} still={reduce} />
            <div className="lr-body">
              <strong>{sessionMistakes > 0 ? t('mistakes.title') : t('mistakes.courseTitle')}</strong>
              <p>{sessionMistakes > 0 ? t('mistakes.body', { n: sessionMistakes }) : t('mistakes.courseBody', { n: courseOpen })}</p>
              <div className="lr-actions">
                {sessionMistakes > 0 && <button className="btn primary" onClick={onReviewMistakes}><Icon name="chat" size={17} /> {t('mistakes.start')}</button>}
                {courseOpen > 0 && courseDone && <button className={`btn ${sessionMistakes > 0 ? 'quiet' : 'primary'}`} onClick={() => navigate(`mistakes/${topicId}`)}>{t('mistakes.course', { n: courseOpen })}</button>}
              </div>
            </div>
          </motion.section>
        )}
        {wins.length > 0 && (
          <motion.ul className="wins" {...rise(0.42)}>
            {wins.map((w) => (
              <li key={w.key}>
                {w.level ? <span className="lv-badge"><span>{w.level}</span></span> : <span className="w-ico" style={w.tier ? { ['--tier' as string]: w.tier } : undefined}><Icon name={w.icon!} size={18} strokeWidth={2.2} /></span>}
                <span className="w-body"><strong>{w.title}</strong>{w.sub && <span>{w.sub}</span>}</span>
              </li>
            ))}
          </motion.ul>
        )}
        {mode.kind === 'lesson' && lessonMode !== 'game' && settings.interludes && <InterludeTeaser lessonId={mode.conceptId} />}
        <motion.div className="complete-actions" {...rise(0.5)}>
          {nextConcept && (
            <button className="btn primary lg block" autoFocus onClick={() => navigate(`learn/${nextConcept}`)}>
              {t('complete.next')} <Icon name="arrow" size={18} className="arrow" />
            </button>
          )}
          {bonusConcept && bonusMeta && (
            <button className={`btn lg block bonus-btn d${bonusDepth} ${nextConcept ? '' : 'primary'}`} autoFocus={!nextConcept} onClick={() => navigate(`learn/${bonusConcept}`)}>
              <Icon name={bonusDepth === 3 ? 'trophy' : 'layers'} size={17} /> {t(`complete.bonus${bonusDepth === 3 ? 3 : 2}`, { n: bonusMeta.estimated_minutes })}
            </button>
          )}
          {stars > 0 && stars < 3 && <button className="btn lg block" onClick={onReplay}><Icon name="reset" size={17} /> {t('game.forStars')}</button>}
          <button className={`btn lg block ${nextConcept || bonusConcept ? 'quiet' : 'primary'}`} autoFocus={!nextConcept && !bonusConcept} onClick={() => navigate('', true)}>
            {t('complete.home')}
          </button>
        </motion.div>
      </div>
    </main>
  );
}

/** After Lux walked through the mistakes. */
function MistakesDone({ outcomes, topicId, afterLesson, nextConcept }: { outcomes: Outcome[]; topicId?: string; afterLesson: number; nextConcept?: string }) {
  const { t, lib, settings, progress } = useApp();
  const reduce = prefersReducedMotion(settings);
  const total = outcomes.filter((o) => o.problem).length;
  const solved = outcomes.filter((o) => o.problem && o.correct).length;
  const all = total > 0 && solved === total;
  let next: string | null = null;
  if (nextConcept && lib) next = nextAfter(lib.catalog, lib.catalog.topics.find((tp) => tp.id === topicId), nextConcept, progress.completedConcepts, settings.depth).next;
  return (
    <main className="complete" id="main">
      {all && <Confetti reduce={reduce} />}
      <div className="complete-inner">
        <div className="complete-lux"><Lux mood={all ? 'cheer' : 'happy'} size={112} still={reduce} /></div>
        <h1 className="page-title" style={{ marginTop: 8 }}>{all ? t('mistakes.doneTitle') : t('mistakes.partTitle')}</h1>
        <p className="lead" style={{ margin: '6px 0 0' }}>{t('mistakes.doneBody', { solved, total })}</p>
        {!all && <p className="small muted" style={{ marginTop: 10 }}>{t('mistakes.keep')}</p>}
        <div className="complete-actions" style={{ marginTop: 28 }}>
          {afterLesson > 0 && next && (
            <button className="btn primary lg block" autoFocus onClick={() => navigate(`learn/${next}`)}>
              {t('complete.next')} <Icon name="arrow" size={18} className="arrow" />
            </button>
          )}
          {topicId && <button className={`btn lg block ${afterLesson > 0 && next ? 'quiet' : 'primary'}`} onClick={() => navigate(`topic/${topicId}`, true)}>{t('mistakes.toCourse')}</button>}
          <button className="btn lg block quiet" onClick={() => navigate('', true)}>{t('complete.home')}</button>
        </div>
      </div>
    </main>
  );
}
