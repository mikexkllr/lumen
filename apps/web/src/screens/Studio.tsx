/**
 * Lux-Studio: the learner names anything they want to understand, Lux plans a lesson and leads
 * through it at the board. Every beat is written for what just happened – got it at once, needed
 * help, got stuck – and every picture and task has been checked by the engine before it appears.
 * Below it, the led lessons from the courses: they work for everyone, also without a model.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { levelIndex, STUDIO_LEVELS, type GuideAnswer, type GuidePlan, type GuideRequest, type StudioLevel, type TalkStep, type Topic } from '@lumen/engine';
import { Confetti, topicVars } from '../components/art.tsx';
import { LuxConsent } from '../components/LuxChat.tsx';
import { LuxSay } from '../components/LuxMoments.tsx';
import { Lux } from '../components/Lux.tsx';
import { EASE, Footer, Stage } from '../components/stage.tsx';
import { BackButton, Icon, useConfirm } from '../components/ui.tsx';
import { askGuide, useGuideMode } from '../lib/guide.ts';
import { href, navigate } from '../lib/router.ts';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play, vibrate } from '../lib/sound.ts';
import { useApp } from '../lib/store.tsx';
import { SubjectArt, SUBJECTS } from '../components/SubjectArt.tsx';
import { defaultPathId } from './Home.tsx';
import { LuxStage, type BeatOutcome } from './LuxStage.tsx';

const RECENT = 'lumen.studio.recent';
interface Recent { topic: string; level: StudioLevel; title: string }
function readRecent(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as Recent[];
    return Array.isArray(list) ? list.filter((r) => typeof r?.topic === 'string' && typeof r?.title === 'string' && STUDIO_LEVELS.includes(r.level)).slice(0, 4) : [];
  } catch {
    return [];
  }
}
function remember(r: Recent) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([r, ...readRecent().filter((x) => x.topic !== r.topic)].slice(0, 4)));
  } catch {
    /* private mode: the list just stays empty */
  }
}

/** The tab "Lux": ask for any topic, or pick one of his prepared lessons. */
export function LuxHome({ course, area }: { course?: Topic; area?: string }) {
  const app = useApp();
  const { t, lib, settings, progress, events } = app;
  const reduce = prefersReducedMotion(settings);
  const { mode, info } = useGuideMode();
  // from a course page: its title and stage are filled in
  const [topic, setTopic] = useState(course?.title ?? '');
  const [level, setLevel] = useState<StudioLevel>(course ? (['school', 'school', 'school', 'uni', 'uni', 'pro'] as const)[levelIndex(course.level)] ?? 'school' : settings.goal === 'work' ? 'uni' : 'school');
  const route = (text: string) => `studio/${level}/${encodeURIComponent(text)}${course && text === course.title ? `/${course.id}` : ''}`;
  const [consent, setConsent] = useState<string | null>(null);
  const [recent] = useState(readRecent);
  const [showAll, setShowAll] = useState(!!area);
  const [filter, setFilter] = useState(area ?? 'all');
  const ideas = useMemo(() => {
    const all = t('studio.ideas').split('|');
    const from = Math.floor(Math.random() * all.length);
    return [0, 1, 2].map((i) => all[(from + i * 3) % all.length]);
  }, [settings.locale]); // eslint-disable-line react-hooks/exhaustive-deps

  const led = useMemo(() => {
    if (!lib) return [];
    // the learner's own subject first, then the others in their usual order
    const mine = settings.pathId ?? defaultPathId(lib.catalog, events);
    const rank = (a?: string) => (SUBJECTS as readonly string[]).indexOf(a ?? '');
    return lib.catalog.paths
      .flatMap((p) => p.topics.flatMap((tid) => {
        const tp = lib.catalog.topics.find((x) => x.id === tid);
        return (tp?.units ?? []).flatMap((u) => u.concepts).filter((c) => lib.catalog.concepts[c]?.mode === 'lux').map((id) => ({ id, topic: tp!, path: p, meta: lib.catalog.concepts[id], done: progress.completedConcepts.has(id) }));
      }))
      .sort((a, b) => Number(a.done) - Number(b.done) || Number(b.path.id === mine) - Number(a.path.id === mine) || rank(a.path.area) - rank(b.path.area));
  }, [lib, settings.pathId, events, progress.completedConcepts]);

  const available = SUBJECTS.filter((a) => led.some((l) => l.topic.area === a));
  const subject = available.find((a) => a === filter) ?? 'all';
  const visible = led.filter((l) => subject === 'all' || l.topic.area === subject);
  const suggestions = subject === 'all' ? [...(recent.length ? [recent[0].title] : []), ...ideas] : visible.map((l) => l.topic.title);
  const start = (text: string) => {
    const clean = text.trim().slice(0, 120);
    if (clean.length < 2) return;
    if (mode === 'ask') {
      setConsent(clean);
      return;
    }
    navigate(route(clean));
  };
  const studio = mode === 'on' || mode === 'ask' || mode === 'loading';
  return (
    <main id="main" className="fade-in lux-home">
      {area && <BackButton className="solo" to={`discover/${area}`} />}
      <LuxSay mood="wave" size={92} still={reduce} className="lux-hero">
        <h1>{t(studio ? 'studio.title' : 'studio.titleLed')}</h1>
        <p>{t(studio ? 'studio.sub' : 'studio.subLed')}</p>
      </LuxSay>
      {studio && (
        <form className="studio-ask" onSubmit={(e) => { e.preventDefault(); start(topic); }}>
          <label htmlFor="studio-topic" className="sr-only">{t('studio.placeholder')}</label>
          <input id="studio-topic" value={topic} maxLength={120} placeholder={t('studio.placeholder')} onChange={(e) => setTopic(e.target.value)} enterKeyHint="go" autoComplete="off" />
          {consent === null && topic.trim().length < 2 && (
            <div className="studio-ideas" role="group" aria-label={t('studio.ideasLabel')}>
              {[...new Set(suggestions)].slice(0, 3).map((i) => <button key={i} type="button" className="lux-chip" onClick={() => setTopic(i)}><Icon name="sparkles" size={14} />{i}</button>)}
            </div>
          )}
          <strong className="studio-label">{t('studio.pick')}</strong>
          <div className="seg-control" role="radiogroup" aria-label={t('studio.level')}>
            {STUDIO_LEVELS.map((l) => <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)}>{t(`studio.level.${l}`)}</button>)}
          </div>
          {consent !== null && info ? (
            <LuxConsent info={info} onDecide={(allow) => { app.updateSettings(allow ? { tutorConsent: true } : { tutor: false, tutorConsent: false }); if (allow) navigate(route(consent)); setConsent(null); }} />
          ) : (
            <button type="submit" className="btn primary lg block" disabled={topic.trim().length < 2 || mode === 'loading'}>{t('studio.go')} <Icon name="arrow" size={18} className="arrow" /></button>
          )}
        </form>
      )}
      {led.length > 0 && (
        <section>
          <div className="section-head"><h2>{t('studio.led')}{subject !== 'all' && ` · ${t(`areaLong.${subject}`)}`}</h2></div>
          <div className="lux-chips games-filter" role="group" aria-label={t('discover.subjects')}>
            {['all', ...available].map((a) => (
              <button key={a} type="button" className={`lux-chip ${a === subject ? 'primary' : ''}`} aria-pressed={a === subject} onClick={() => { setFilter(a); setShowAll(false); }}>
                {a === 'all' ? t('discover.all') : t(`areaLong.${a}` as 'areaLong.math')}
              </button>
            ))}
          </div>
          <div className="course-rows">
            {(showAll ? visible : visible.slice(0, 6)).map((l) => (
              <a key={l.id} className="course-row" href={href(`learn/${l.id}`)} style={topicVars(l.topic.color)} data-done={l.done}>
                <span className="mode-tile" data-area={l.topic.area}><SubjectArt area={l.topic.area} /></span>
                <span className="cr-body"><strong>{l.meta.title}</strong><span>{l.topic.title} · {t('home.minutes', { n: l.meta.estimated_minutes })}</span></span>
                <Icon name={l.done ? 'check' : 'play'} size={16} />
              </a>
            ))}
          </div>
          {!showAll && visible.length > 6 && <button type="button" className="btn quiet block" onClick={() => setShowAll(true)}>{t('badges.all', { n: visible.length })}</button>}
        </section>
      )}
    </main>
  );
}

type Phase = 'planning' | 'plan' | 'beat' | 'writing' | 'done' | 'failed';
const deeper = (l: StudioLevel): StudioLevel => STUDIO_LEVELS[Math.min(STUDIO_LEVELS.length - 1, STUDIO_LEVELS.indexOf(l) + 1)];

/** A lesson on any topic, made by Lux while it runs. */
export function Studio({ topic, level, course }: { topic: string; level: StudioLevel; course?: string }) {
  const app = useApp();
  const { t, settings } = app;
  const reduce = prefersReducedMotion(settings);
  const confirm = useConfirm();
  const { mode } = useGuideMode();
  const [phase, setPhase] = useState<Phase>('planning');
  const [plan, setPlan] = useState<GuidePlan | null>(null);
  const [refuse, setRefuse] = useState<string | null>(null);
  const [beat, setBeat] = useState<TalkStep | null>(null);
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<BeatOutcome[]>([]);
  const [stepDone, setStepDone] = useState(false);
  /** An extra, easier beat after one that was too hard (at most once per goal). */
  const [again, setAgain] = useState(false);
  const log = useRef<NonNullable<GuideRequest['log']>>([]);
  const ahead = useRef<{ index: number; answer: Promise<GuideAnswer> } | null>(null);
  const startedAt = useRef(Date.now());
  const xpBefore = useRef(app.progress.xpTotal);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const ask = (req: Partial<GuideRequest>) => askGuide({ v: 1, job: 'plan', locale: settings.locale, topic, level, course, history: [], ...req }, { allowed: mode === 'on', byok: settings.tutorByok });
  const write = (p: GuidePlan, i: number, easier = false) => ask({ job: 'beat', plan: p, index: i, log: log.current.slice(-8), easier });

  const makePlan = async () => {
    setPhase('planning');
    setRefuse(null);
    const ans = await ask({});
    if (!live.current) return;
    if ('refuse' in ans) {
      setRefuse(ans.refuse);
      setPhase('failed');
    } else if ('plan' in ans) {
      setPlan(ans.plan);
      remember({ topic, level, title: topic });
      setPhase('plan');
      play(settings.sound, 'reveal');
      // the first beat is written while the plan is being read
      ahead.current = { index: 0, answer: write(ans.plan, 0) };
    } else setPhase('failed');
  };
  useEffect(() => {
    if (mode === 'on') void makePlan();
    if (mode === 'off' || mode === 'ask') navigate('lux', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const open = async (i: number, easier = false) => {
    if (!plan) return;
    setPhase('writing');
    const ready = !easier && ahead.current?.index === i ? ahead.current.answer : write(plan, i, easier);
    ahead.current = null;
    let ans = await ready;
    if (!('beat' in ans) && live.current) ans = await write(plan, i, easier);
    if (!live.current) return;
    if ('beat' in ans) {
      setBeat({ ...ans.beat, id: `studio/b${i + 1}` });
      setIndex(i);
      setAgain(easier);
      setStepDone(false);
      setPhase('beat');
      if (i + 1 < plan.goals.length) ahead.current = { index: i + 1, answer: write(plan, i + 1) };
    } else if (i + 1 < plan.goals.length) void open(i + 1);
    else finish();
  };

  const finish = () => {
    const problems = outcomesRef.current.filter((o) => o.problem);
    app.addEvents([{ type: 'concept_completed', conceptId: 'studio', topicId: 'studio', problems: problems.length, firstTryCorrect: problems.filter((o) => o.firstTry).length, durationMs: Date.now() - startedAt.current }]);
    play(settings.sound, 'complete');
    vibrate(settings.haptics, [20, 60, 40]);
    setPhase('done');
  };
  const outcomesRef = useRef(outcomes);
  outcomesRef.current = outcomes;

  const onDone = (o: BeatOutcome) => {
    if (!plan) return;
    outcomesRef.current = [...outcomes, o];
    setOutcomes(outcomesRef.current);
    log.current.push({ goal: plan.goals[index], result: o.result, note: o.note?.slice(0, 160) });
    if (o.result === 'stuck' && !again) {
      ahead.current = null;
      void open(index, true);
    } else if (index + 1 < plan.goals.length) void open(index + 1);
    else finish();
  };

  const exit = async () => {
    if (phase === 'beat' && index > 0 && !(await confirm({ title: t('player.leaveTitle'), body: t('studio.leaveBody'), confirm: t('player.leaveYes'), cancel: t('player.leaveNo'), danger: true }))) return;
    navigate('lux', true);
  };

  const rise = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, delay, ease: EASE } });
  if (phase === 'done' && plan) {
    const gained = app.progress.xpTotal - xpBefore.current;
    return (
      <main className="complete" id="main">
        <Confetti reduce={reduce} />
        <div className="complete-inner">
          <div className="complete-lux rays"><LuxSay mood="party" size={112} still={reduce} className="stacked">{t('studio.doneLux')}</LuxSay></div>
          <h1 className="page-title" style={{ marginTop: 8 }}>{plan.title}</h1>
          {gained > 0 && <p className="lead" style={{ margin: '6px 0 0' }}>+{gained} XP</p>}
          <ol className="studio-goals done">
            {plan.goals.map((g, i) => <motion.li key={i} {...rise(0.2 + i * 0.08)}><Icon name="check" size={15} strokeWidth={3} /> {g}</motion.li>)}
          </ol>
          <div className="complete-actions">
            {level !== 'pro' && <button className="btn primary lg block" onClick={() => navigate(`studio/${deeper(level)}/${encodeURIComponent(topic)}`, true)}>{t('studio.deeper')} · {t(`studio.level.${deeper(level)}`)} <Icon name="arrow" size={18} className="arrow" /></button>}
            <button className={`btn lg block ${level === 'pro' ? 'primary' : 'quiet'}`} onClick={() => navigate('lux', true)}>{t('studio.newTopic')}</button>
          </div>
        </div>
      </main>
    );
  }
  return (
    <div className="lesson">
      <div className="lesson-top">
        <div className="inner">
          <button className="icon-btn" onClick={exit} aria-label={t('player.close')}><Icon name="close" size={22} /></button>
          <div className="seg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={plan?.goals.length ?? 6} aria-valuenow={plan ? index + 1 : 0} aria-label={t('player.progress', { n: index + 1, total: plan?.goals.length ?? 6 })}>
            {(plan?.goals ?? [0, 1, 2, 3, 4, 5]).map((_g, i) => <span key={i} className={`seg ${phase === 'beat' || phase === 'writing' ? (i < index || (i === index && stepDone) ? 'done' : i === index ? 'current' : '') : ''}`}><i /></span>)}
          </div>
        </div>
      </div>
      {phase === 'beat' && beat && (
        <LuxStage
          key={`${beat.id}-${again}`}
          step={beat}
          titles={{ course, lesson: plan?.title }}
          onAttempt={(a) => app.addEvents([{ type: 'attempt', stepId: beat.id, conceptId: 'studio', context: 'lesson', seed: 0, ...a, state: undefined }])}
          onConcluded={() => setStepDone(true)}
          onDone={onDone}
        />
      )}
      {(phase === 'planning' || phase === 'writing') && (
        <Stage reduce={reduce}>
          <div className="studio-wait" role="status">
            <Lux mood="think" size={120} still={reduce} />
            <p className="prompt">{phase === 'planning' ? t('studio.planning', { topic }) : t('studio.writing')}</p>
            <span className="lux-typing" aria-hidden="true"><span /><span /><span /></span>
          </div>
        </Stage>
      )}
      {phase === 'plan' && plan && (
        <>
          <Stage reduce={reduce}>
            <section className="ls-say"><span className="ls-face"><Lux mood="happy" size={64} still={reduce} /></span><div className="ls-bubbles"><div className="ls-bubble"><p>{t('studio.planLux')}</p></div></div></section>
            <h1 className="explain-title">{plan.title}</h1>
            <ol className="studio-goals">
              {plan.goals.map((g, i) => <motion.li key={i} {...rise(0.1 + i * 0.07)}><b>{i + 1}</b> {g}</motion.li>)}
            </ol>
          </Stage>
          <Footer state="idle" onEnter={() => void open(0)}>
            <div className="foot-actions"><button className="btn grow primary" autoFocus onClick={() => void open(0)}>{t('intro.go')} <Icon name="arrow" size={18} className="arrow" /></button></div>
          </Footer>
        </>
      )}
      {phase === 'failed' && (
        <>
          <Stage reduce={reduce}>
            <div className="studio-wait"><Lux mood={refuse ? 'idle' : 'oops'} size={120} still={reduce} /><p className="prompt" role="alert">{refuse ?? t('studio.failed')}</p></div>
          </Stage>
          <Footer state="idle">
            <div className="foot-actions">
              {!refuse && <button className="btn" onClick={() => void makePlan()}>{t('retry')}</button>}
              <button className="btn grow primary" onClick={() => navigate('lux', true)}>{t('studio.newTopic')}</button>
            </div>
          </Footer>
        </>
      )}
    </div>
  );
}
