import { bestStars, buildReviewSession, dueItems, isLastCorePart, lessonExtras, sessionSize, type Catalog, type LumenEvent, type ProgressSummary, type Topic } from '@lumen/engine';
import { SubjectArt, SUBJECTS } from '../components/SubjectArt.tsx';
import { ThemeToggle } from '../components/Appearance.tsx';
import { Cover, topicVars } from '../components/art.tsx';
import { Icon, Note, Ring, Sheet, PageHeader } from '../components/ui.tsx';
import { href, navigate } from '../lib/router.ts';
import type { Settings } from '../lib/settings.ts';
import { useApp } from '../lib/store.tsx';
import { useGamification } from '../lib/gamify.ts';
import { useEffect, useMemo, useState, useRef } from 'react';
import { Stars } from '../components/Stars.tsx';
import { Lux, type LuxMood } from '../components/Lux.tsx';
import { gameFace } from '../lib/gameFace.ts';
import { LuxSay } from '../components/LuxMoments.tsx';
import { StreakHero } from '../components/Streaks.tsx';
import { FigureThumb, useLessonPictures } from '../components/LessonArt.tsx';
import { depthOfLesson, lessonBlurb, lessonTag, type DepthGoal } from '../lib/lessons.ts';
import { AnimatePresence, motion } from 'motion/react';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play } from '../lib/sound.ts';
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import './home.css';

export type NodeState = 'done' | 'next' | 'later' | 'locked';

/** An optional lesson that goes deeper than the core (hangs below the last core part of its concept). */
export interface PathExtra {
  conceptId: string;
  depth: 2 | 3;
  minutes: number;
  problems: number;
  state: 'done' | 'next' | 'open';
}

export interface PathNode {
  conceptId: string;
  title: string;
  /** "Teil 2 von 3" for a concept cut into several lessons. */
  part: { n: number; total: number } | null;
  summary?: string;
  minutes: number;
  problems: number;
  state: NodeState;
  extras: PathExtra[];
  /** A game, or a lesson led by Lux. */
  mode?: 'game' | 'lux';
  /** Games: the widget they are played with. */
  game?: string;
}

export interface PathUnit {
  topicId: string;
  topicTitle: string;
  unitId: string;
  unitIndex: number;
  title: string;
  nodes: PathNode[];
  review: { state: 'done' | 'open' | 'later'; cards: string[] } | null;
}

/**
 * The learning path as units of lessons with their states. `goal` is how deep
 * the learner wants to go: extras up to that depth are part of the way (they
 * can become the next lesson), deeper ones stay optional.
 *
 * The next lesson is the first open one, but a course the learner never
 * touched does not pull them back when they are already further along – a
 * new course added at the front of a path must not send someone who is
 * solving equations back to counting. Such courses stay open to visit.
 */
export function buildPath(catalog: Catalog, pathId: string, progress: ProgressSummary, startAt: Settings['startAt'], reviewedUnits: Set<string>, goal: DepthGoal = 1): { units: PathUnit[]; next: string | null } {
  const path = catalog.paths.find((p) => p.id === pathId) ?? catalog.paths[0];
  const units: PathUnit[] = [];
  let next: string | null = null;
  let reachedStart = !startAt || !path.topics.includes(startAt.topic);
  const started = path.topics.map((tid) => !!catalog.topics.find((tp) => tp.id === tid)?.units.some((u) => u.concepts.some((c) => progress.completedConcepts.has(c))));
  const furthest = started.lastIndexOf(true);
  // games and lessons with Lux are stops along the way: one that was passed by never pulls the learner back,
  // and it does not keep the next course locked
  const onPath = path.topics.flatMap((tid) => catalog.topics.find((tp) => tp.id === tid)?.units.flatMap((u) => u.concepts) ?? []);
  const lastDone = onPath.reduce((last, id, i) => (progress.completedConcepts.has(id) ? i : last), -1);
  const passedBy = new Set(onPath.filter((id, i) => i < lastDone && catalog.concepts[id]?.mode));
  for (const [ti, tid] of path.topics.entries()) {
    const topic = catalog.topics.find((tp) => tp.id === tid);
    if (!topic) continue;
    // an untouched course behind the learner's position is not where they go next
    const onTheWay = started[ti] || ti > furthest;
    const prereqsDone = topic.prerequisites.every((p) => {
      const tp = catalog.topics.find((x) => x.id === p);
      return !tp || tp.units.flatMap((u) => u.concepts).every((c) => progress.completedConcepts.has(c) || !!catalog.concepts[c]?.mode);
    });
    topic.units.forEach((u, ui) => {
      if (!reachedStart && startAt && startAt.topic === tid && (!startAt.unit || startAt.unit === u.id)) reachedStart = true;
      const nodes = u.concepts.map((cid): PathNode => {
        const meta = catalog.concepts[cid];
        let state: NodeState;
        if (progress.completedConcepts.has(cid)) state = 'done';
        else if (!next && reachedStart && onTheWay && !passedBy.has(cid)) {
          next = cid;
          state = 'next';
        } else state = prereqsDone || next === null ? 'later' : 'locked';
        const extras = (isLastCorePart(catalog, cid) ? lessonExtras(catalog, cid) : []).map((id): PathExtra => {
          const em = catalog.concepts[id];
          const depth = depthOfLesson(em) as 2 | 3;
          let es: PathExtra['state'] = 'open';
          if (progress.completedConcepts.has(id)) es = 'done';
          else if (!next && reachedStart && onTheWay && depth <= goal) {
            next = id;
            es = 'next';
          }
          return { conceptId: id, depth, minutes: em?.estimated_minutes ?? 2, problems: em?.problems ?? 0, state: es };
        });
        return { conceptId: cid, title: meta?.title ?? cid, part: meta && (meta.parts ?? 1) > 1 ? { n: meta.part, total: meta.parts } : null, summary: lessonBlurb(meta), minutes: meta?.estimated_minutes ?? 5, problems: meta?.problems ?? 0, state, extras, mode: meta?.mode, game: meta?.game };
      });
      const cards = u.concepts.flatMap((c) => catalog.concepts[c]?.srsCards ?? []);
      const allDone = u.concepts.every((c) => progress.completedConcepts.has(c));
      units.push({
        topicId: tid,
        topicTitle: topic.title,
        unitId: u.id,
        unitIndex: ui + 1,
        title: u.title,
        nodes,
        review: u.review && cards.length ? { state: reviewedUnits.has(u.id) ? 'done' : allDone ? 'open' : 'later', cards } : null,
      });
    });
  }
  if (!next) {
    for (const u of units) for (const n of u.nodes) if (!next && n.state !== 'done') { next = n.conceptId; n.state = 'next'; }
  }
  return { units, next };
}

const conceptsOf = (tp: Topic) => tp.units.flatMap((u) => u.concepts);

/** No path chosen on this device (e.g. after signing in): the path of the latest lesson, else math. */
export function defaultPathId(catalog: Catalog, events: readonly LumenEvent[]): string {
  let last: string | null = null;
  for (const e of events) if (e.type === 'concept_completed' && catalog.paths.some((p) => p.topics.includes(e.topicId))) last = e.topicId;
  const byTopic = last ? catalog.paths.find((p) => p.topics.includes(last)) : undefined;
  return (byTopic ?? catalog.paths.find((p) => p.area === 'math') ?? catalog.paths[0]).id;
}

function greeting(locale: string): string {
  const h = new Date().getHours();
  const de = locale.startsWith('de');
  if (h < 5) return de ? 'Noch wach?' : 'Still up?';
  if (h < 11) return de ? 'Guten Morgen' : 'Good morning';
  if (h < 17) return de ? 'Guten Tag' : 'Good afternoon';
  return de ? 'Guten Abend' : 'Good evening';
}

/** A concept on the path: its short core lessons in order and the optional lessons that go deeper. */
export interface PathConcept {
  key: string;
  title: string;
  summary?: string;
  parts: PathNode[];
  extras: PathExtra[];
  state: NodeState;
  /** The lesson a tap on the concept leads to: the next open one, else the first (to repeat it). */
  target: string;
  minutes: number;
  mode?: 'game' | 'lux';
  game?: string;
}

/**
 * Lessons of a unit, bundled by concept. A concept is cut into several short lessons and
 * has bonus lessons – the path shows one row per concept and keeps the rest one tap away.
 */
export function groupConcepts(catalog: Catalog, nodes: PathNode[]): PathConcept[] {
  const out: PathConcept[] = [];
  for (const n of nodes) {
    const key = catalog.concepts[n.conceptId]?.group ?? n.conceptId;
    const last = out[out.length - 1];
    if (last && last.key === key) {
      last.parts.push(n);
      last.extras.push(...n.extras);
    } else out.push({ key, title: n.title, summary: n.summary, parts: [n], extras: [...n.extras], state: 'later', target: n.conceptId, minutes: 0, mode: n.mode, game: n.game });
  }
  for (const c of out) {
    const open = c.parts.find((p) => p.state !== 'done');
    const nextPart = c.parts.find((p) => p.state === 'next');
    const nextExtra = c.extras.find((x) => x.state === 'next');
    c.state = nextPart || nextExtra ? 'next' : open ? open.state : 'done';
    c.target = nextPart?.conceptId ?? nextExtra?.conceptId ?? open?.conceptId ?? c.parts[0].conceptId;
    c.minutes = c.parts.reduce((sum, p) => sum + p.minutes, 0);
  }
  return out;
}

/** The streak, top right on the home screen: lit once today counts. XP and levels live on the profile. */
function StreakPill() {
  const { t, progress } = useApp();
  return (
    <a className={`pill streak ${progress.streak.todayDone ? 'on' : ''}`} href={href('streak')} title={progress.streak.todayDone ? t('home.streakSafe') : t('home.streakOpen')} aria-label={`${t('home.streakN', { n: progress.streak.current })} – ${progress.streak.todayDone ? t('home.streakSafe') : t('home.streakOpen')}`}>
      <Icon name="flame" size={17} /> {progress.streak.current}
    </a>
  );
}

const NODE_ICON: Record<NodeState, string | null> = { done: 'check', next: 'play', locked: 'lock', later: null };

/** Everything inside one concept: its lessons in order and the bonus lessons. */
function ConceptSheet({ concept, onClose }: { concept: PathConcept; onClose(): void }) {
  const { t } = useApp();
  const target = [...concept.parts, ...concept.extras].find((x) => x.conceptId === concept.target);
  return (
    <Sheet label={concept.title} onClose={onClose}>
      {concept.summary && <p className="muted sheet-lead">{concept.summary}</p>}
      <ol className="lesson-list in-sheet">
        {concept.parts.map((n, i) => (
          <li key={n.conceptId}>
            <a className="lesson-row" data-state={n.state} href={href(`learn/${n.conceptId}`)} aria-label={`${n.part ? t('lesson.part', { n: n.part.n, total: n.part.total }) : n.title} – ${t(`node.${n.state}` as 'node.done')}`}>
              <span className="node">{NODE_ICON[n.state] ? <Icon name={NODE_ICON[n.state]!} size={n.state === 'done' ? 17 : 15} strokeWidth={2.5} /> : i + 1}</span>
              <span className="lr-body">
                <span className="t">{n.part ? t('lesson.part', { n: n.part.n, total: n.part.total }) : n.title}</span>
                <span className="s">{i > 0 && n.summary ? `${n.summary} · ` : ''}{t('intro.problems', { n: n.problems })} · {t('home.minutes', { n: n.minutes })}</span>
              </span>
              <span className="lr-cta">{n.state === 'next' ? t('home.start') : n.state === 'done' ? <Icon name="reset" size={15} /> : <Icon name="chevron" size={16} />}</span>
            </a>
          </li>
        ))}
      </ol>
      {concept.extras.length > 0 && (
        <>
          <p className="eyebrow sheet-sub">{t('lesson.extras')}</p>
          <div className="extra-row" role="group" aria-label={t('lesson.extras')}>
            {concept.extras.map((x) => (
              <a key={x.conceptId} className={`extra-chip d${x.depth}`} data-state={x.state} href={href(`learn/${x.conceptId}`)} aria-label={`${concept.title} – ${t(`depth.name${x.depth}`)}${x.state === 'done' ? ` – ${t('node.done')}` : ''}`}>
                <Icon name={x.state === 'done' ? 'check' : x.depth === 3 ? 'trophy' : 'layers'} size={14} strokeWidth={x.state === 'done' ? 3 : 2} />
                {t(`depth.name${x.depth}`)}
                <span className="x-meta">{t('home.minutes', { n: x.minutes })}</span>
              </a>
            ))}
          </div>
        </>
      )}
      <a className="btn primary lg block sheet-go" href={href(`learn/${concept.target}`)}>
        {concept.state === 'done' ? t('path.again') : concept.state === 'next' && concept.parts.some((p) => p.state === 'done') ? t('home.continue') : t('home.start')}
        {target && 'part' in target && target.part ? ` · ${t('lesson.part', { n: target.part.n, total: target.part.total })}` : ''} <Icon name="arrow" size={18} className="arrow" />
      </a>
    </Sheet>
  );
}

/** What stands in for the picture of a game (its face and the stars won) or of a lesson with Lux. */
function ModeArt({ concept, stars, big = false }: { concept: PathConcept; stars: number; big?: boolean }) {
  if (concept.mode === 'lux') return <span className={`mode-tile lux ${big ? 'big' : ''}`}><Lux size={big ? 92 : 44} mood={big ? 'wave' : 'idle'} still={!big} label="" /></span>;
  return (
    <span className={`mode-tile game ${big ? 'big' : ''}`}>
      <span className="mt-face" aria-hidden="true">{gameFace(concept.game)}</span>
      {concept.state === 'done' && <Stars n={stars} size={big ? 22 : 12} />}
    </span>
  );
}

/** Units of one course: a row per concept with its picture, the next lesson as a card, the unit's review at the end, the goal last. */
export function UnitList({ topic, units }: { topic: Topic; units: PathUnit[] }) {
  const { t, lib, events } = useApp();
  const stars = useMemo(() => bestStars(events), [events]);
  const [open, setOpen] = useState<PathConcept | null>(null);
  const pictures = useLessonPictures(topic.id);
  if (!lib) return null;
  const pictureOf = (c: PathConcept) => pictures?.get(c.target) ?? c.parts.map((p) => pictures?.get(p.conceptId)).find(Boolean) ?? null;
  const left = units.flatMap((u) => u.nodes).filter((n) => n.state !== 'done').length;
  return (
    <div style={topicVars(topic.color)}>
      {units.map((u) => {
        const concepts = groupConcepts(lib.catalog, u.nodes);
        const done = concepts.filter((c) => c.state === 'done').length;
        const finished = done === concepts.length;
        return (
          <section key={u.unitId} className="unit-block" aria-labelledby={`u-${u.unitId}`}>
            <div className="unit-head" data-done={finished}>
              <span className="unit-no">{finished ? <Icon name="check" size={18} strokeWidth={3} /> : u.unitIndex}</span>
              <div>
                <h3 id={`u-${u.unitId}`}>{u.title}</h3>
                <p>{finished ? t('path.unitDone') : t('home.unitProgress', { done, n: concepts.length })}</p>
              </div>
            </div>
            <ol className="lesson-list">
              {concepts.map((c, i) => {
                const many = c.parts.length + c.extras.length > 1;
                const label = `${c.title} – ${t(`node.${c.state}` as 'node.done')}`;
                const picture = pictureOf(c);
                if (c.state === 'next') {
                  // where the learner is: the next lesson as a card with its picture
                  const part = c.parts.find((p) => p.conceptId === c.target)?.part;
                  const extra = c.extras.find((x) => x.conceptId === c.target);
                  const selected = extra ?? c.parts.find((p) => p.conceptId === c.target);
                  const problems = selected?.problems ?? 0;
                  return (
                    <li key={c.key}>
                      <a className="lesson-row next-card" data-state="next" data-mode={c.mode} href={href(`learn/${c.target}`)} aria-label={label}>
                        <span className="node"><Icon name={c.mode === 'game' ? 'game' : c.mode === 'lux' ? 'chat' : 'play'} size={15} strokeWidth={2.5} /></span>
                        <span className="nc">
                          <span className={`nc-art ${picture || c.mode ? '' : 'cover-frame'}`}>{c.mode ? <ModeArt concept={c} stars={0} big /> : picture ? <FigureThumb params={picture} locale={lib.locale} base={320} /> : <Cover motif={topic.icon} color={topic.color} />}</span>
                          <span className="nc-body">
                            <span className="nc-kicker">{c.mode ? t(c.mode === 'game' ? 'game.chip' : 'stage.withLux') : t('path.nextUp')}{part ? ` · ${t('lesson.part', { n: part.n, total: part.total })}` : extra ? ` · ${t(`depth.name${extra.depth}`)}` : ''}</span>
                            <span className="t">{c.title}</span>
                            {c.summary && <span className="s">{c.summary}</span>}
                            <span className="nc-foot">
                              <span className="nc-meta">{c.mode === 'game' ? t('game.rounds', { n: problems }) : t('intro.problems', { n: problems })} · {t('home.minutes', { n: selected?.minutes ?? c.minutes })}</span>
                              <span className="lr-cta">{c.mode === 'game' ? t('game.play') : c.parts.some((p) => p.state === 'done') ? t('home.continue') : t('home.start')} <Icon name="arrow" size={16} /></span>
                            </span>
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                }
                const inner = (
                  <>
                    <span className="node">{NODE_ICON[c.state] ? <Icon name={NODE_ICON[c.state]!} size={c.state === 'done' ? 17 : 15} strokeWidth={2.5} /> : c.mode ? <Icon name={c.mode === 'game' ? 'game' : 'chat'} size={17} strokeWidth={2.2} /> : i + 1}</span>
                    <span className="lr-body">
                      <span className="t">{c.title}</span>
                      <span className="s">
                        {many && (
                          <span className="pips" aria-hidden="true">
                            {c.parts.map((p) => <i key={p.conceptId} data-on={p.state === 'done'} />)}
                            {c.extras.map((x) => <i key={x.conceptId} className="x" data-on={x.state === 'done'} />)}
                          </span>
                        )}
                        {c.summary ?? t('home.minutes', { n: c.minutes })}
                      </span>
                    </span>
                    {c.mode ? (
                      <span className="lr-thumb mode"><ModeArt concept={c} stars={stars.get(c.target) ?? 0} /></span>
                    ) : picture ? (
                      <span className="lr-thumb"><FigureThumb params={picture} locale={lib.locale} base={230} zoom={1.12} /></span>
                    ) : (
                      <span className="lr-cta">{c.state === 'done' ? <Icon name="reset" size={15} /> : <Icon name="chevron" size={16} />}</span>
                    )}
                  </>
                );
                return (
                  <li key={c.key}>
                    {/* a concept with several lessons opens to show them */}
                    {many ? (
                      <button type="button" className="lesson-row" data-state={c.state} aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(c)}>{inner}</button>
                    ) : (
                      <a className="lesson-row" data-state={c.state} data-mode={c.mode} href={href(`learn/${c.target}`)} aria-label={label}>{inner}</a>
                    )}
                  </li>
                );
              })}
              {u.review && (
                <li>
                  <a className="lesson-row review-row" data-state={u.review.state === 'done' ? 'done' : 'later'} href={href(`practice/unit/${u.unitId}`)}>
                    <span className="node"><Icon name={u.review.state === 'done' ? 'check' : 'review'} size={16} /></span>
                    <span className="lr-body">
                      <span className="t">{t('node.review')}</span>
                      <span className="s">{u.review.state === 'done' ? t('node.reviewDone') : u.review.state === 'open' ? t('node.reviewOpen') : t('home.reviewLater')}</span>
                    </span>
                    <span className="lr-cta"><Icon name="chevron" size={16} /></span>
                  </a>
                </li>
              )}
            </ol>
          </section>
        );
      })}
      <div className="course-goal" data-done={left === 0}>
        <span className="node"><Icon name="trophy" size={18} /></span>
        <span className="lr-body">
          <span className="t">{left === 0 ? t('path.goalDone') : t('path.goal')}</span>
          <span className="s">{left === 0 ? t('path.goalDoneSub') : t('path.goalLeft', { n: left })}</span>
        </span>
      </div>
      {open && <ConceptSheet concept={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function Home() {
  const app = useApp();
  const { t, lib, progress, settings, events } = app;
  if (!lib) return null;
  const catalog = lib.catalog;
  const pathId = settings.pathId ?? defaultPathId(catalog, events);
  const path = catalog.paths.find((p) => p.id === pathId) ?? catalog.paths[0];
  const reviewedUnits = new Set(events.flatMap((e) => (e.type === 'review_session_completed' && e.unitId ? [e.unitId] : [])));
  const { units, next } = buildPath(catalog, pathId, progress, settings.startAt, reviewedUnits, settings.depth);
  const nextMeta = next ? catalog.concepts[next] : null;
  const currentTopic = catalog.topics.find((tp) => tp.id === (nextMeta?.topicId ?? path?.topics[0]));
  const topicConcepts = currentTopic ? conceptsOf(currentTopic) : [];
  const topicDone = topicConcepts.filter((c) => progress.completedConcepts.has(c)).length;
  // an extra (deeper, expert) counts as part of the core lesson it hangs below
  const nextCore = nextMeta && depthOfLesson(nextMeta) > 1 ? ([...(catalog.groups?.[nextMeta.group] ?? [])].reverse().find((id) => depthOfLesson(catalog.concepts[id]) === 1) ?? next) : next;
  const lessonNo = nextCore ? topicConcepts.indexOf(nextCore) + 1 : topicConcepts.length;

  return (
    <main id="main" className="home fade-in">
      <header className="home-bar">
        <LuxHello greeting={greeting(settings.locale)} />
        <div className="row home-tools">
          <a className="path-switch" href={href('paths')}><LayoutGrid size={18} aria-hidden="true" />{t('paths.all')}</a>
          <ThemeToggle />
          <a className="mobile-goal" href={href('settings/learning')} aria-label={`${t('home.goal')}: ${Math.floor(progress.minutesToday)} / ${settings.dailyGoal} min`}>
            <Ring value={progress.minutesToday / settings.dailyGoal} size={34} stroke={4}><Icon name="target" size={16} /></Ring>
          </a>
          <StreakPill />
        </div>
      </header>

      <PathSlider active={path?.id} />
      <div className="home-layout">
        {nextMeta && currentTopic ? (
          <section className="next-lesson" data-area={currentTopic.area} aria-labelledby="cc-title">
            <div className="next-text">
              <a className="cc-course" href={href(`topic/${currentTopic.id}`)}>{currentTopic.title} <Icon name="chevron" size={15} strokeWidth={2.5} /></a>
              <h2 id="cc-title">{nextMeta.title}</h2>
              {lessonBlurb(nextMeta) && <p>{lessonBlurb(nextMeta)}</p>}
            </div>
            <div className="next-art" aria-hidden="true">
              {nextMeta.mode === 'lux' ? <Lux size={125} mood="wave" still={prefersReducedMotion(settings)} /> : nextMeta.mode === 'game' ? <span>{gameFace(nextMeta.game)}</span> : <SubjectArt area={currentTopic.area} />}
              <Icon name="sparkles" size={25} /><Icon name="star" size={18} />
            </div>
            <div className="next-actions">
              <button className="btn primary lg" onClick={() => navigate(`learn/${nextMeta.id}`)}>
                <Icon name={nextMeta.mode === 'game' ? 'game' : 'play'} size={18} />
                {nextMeta.mode === 'game' ? t('game.play') : progress.completedConcepts.size ? t('home.continue') : t('home.start')}
              </button>
              <span><Icon name="clock" size={16} />{t('home.minutes', { n: nextMeta.estimated_minutes })}</span>
            </div>
            <div className="next-progress">
              <span>{depthOfLesson(nextMeta) > 1 ? lessonTag(nextMeta, t) : t('home.lessonOf', { n: lessonNo, total: topicConcepts.length })}</span>
              <div className="progress-bar" role="progressbar" aria-label={currentTopic.title} aria-valuemin={0} aria-valuemax={topicConcepts.length} aria-valuenow={topicDone}>
                <div style={{ width: `${100 * topicDone / topicConcepts.length}%` }} />
              </div>
            </div>
          </section>
        ) : <Note tone="info" icon="trophy">{t('home.allDone')}</Note>}

        <aside className="home-rail" aria-label={t('home.today')}>
          <StreakHero />
          <Today />
          <a className="ask-lux" href={href('lux')}>
            <Lux size={58} still label="" />
            <span><strong>{t('studio.titleLed')}</strong><span>{t('studio.title')}</span></span>
            <Icon name="arrow" size={18} />
          </a>
        </aside>

        {currentTopic && <NextSteps topic={currentTopic} units={units.filter((u) => u.topicId === currentTopic.id)} />}
      </div>
    </main>
  );
}

/** A window into the actual course, including previews and optional deeper lessons. */
function NextSteps({ topic, units }: { topic: Topic; units: PathUnit[] }) {
  const { t, lib, settings } = useApp();
  const [open, setOpen] = useState<PathConcept | null>(null);
  const pictures = useLessonPictures(topic.id);
  if (!lib) return null;
  const concepts = units.flatMap((u) => groupConcepts(lib.catalog, u.nodes));
  const current = concepts.findIndex((c) => c.state === 'next');
  const start = Math.max(0, Math.min(current, concepts.length - 4));
  return (
    <section className="upcoming" style={topicVars(topic.color)} aria-labelledby="steps-title">
      <div className="section-head">
        <h2 id="steps-title">{t('home.path')}</h2>
        <a href={href(`topic/${topic.id}`)}>{t('home.course')} <Icon name="chevron" size={16} /></a>
      </div>
      <ol className="lesson-list">
        {concepts.slice(start, start + 4).map((c, i) => {
          const pic = pictures?.get(c.target);
          const many = c.parts.length + c.extras.length > 1;
          const content = <>
            <span className="node">{c.state === 'later' ? start + i + 1 : <Icon name={NODE_ICON[c.state] ?? 'book'} size={16} />}</span>
            <span className="lr-body"><span className="t">{c.title}</span><span className="s">{c.state === 'done' ? t('node.done') : [t('discover.concepts', { n: c.parts.length }), c.mode === 'game' ? t('game.chip') : c.mode === 'lux' ? t('stage.withLux') : c.summary].filter(Boolean).join(' · ')}</span></span>
            {pic && !c.mode && <span className="lr-thumb"><FigureThumb params={pic} locale={lib.locale} /></span>}
            <Icon name={many ? 'layers' : 'chevron'} className="faint" size={17} />
          </>;
          return (
            <li key={c.key}>{many ? (
              <button type="button" className="lesson-row" data-state={c.state} aria-haspopup="dialog" onClick={() => setOpen(c)}>{content}</button>
            ) : (
              <a className="lesson-row" data-state={c.state} href={href(`learn/${c.target}`)}>{content}</a>
            )}</li>
          );
        })}
      </ol>
      <div className="path-links">
        <a href={href(`discover/${topic.area}`)}><Icon name="layers" size={17} />{t('home.pathMap')}</a>
        <a href={href('settings/learning')}><Icon name="settings" size={17} />{t('settings.depth')} · {t(`depth.name${settings.depth}`)}</a>
      </div>
      {open && <ConceptSheet concept={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/**
 * Lux says hello at the top of the home screen. What he says follows the day:
 * a first hello, a nudge while today's streak is open, pride once it is safe.
 * Tap him and he reacts.
 */
function LuxHello({ greeting }: { greeting: string }) {
  const { t, progress, settings } = useApp();
  const reduce = prefersReducedMotion(settings);
  const [poke, setPoke] = useState<{ n: number; text: string; mood: LuxMood } | null>(null);
  const s = progress.streak;
  const hour = new Date().getHours();
  const fresh = progress.completedConcepts.size === 0;
  const base: { text: string; mood: LuxMood } = fresh
    ? { text: t('luxHello.first'), mood: 'wave' }
    : s.todayDone
      ? { text: t('luxHello.done'), mood: 'happy' }
      : s.current > 0
        ? hour >= 21 || hour < 5
          ? { text: t('luxHello.night', { n: s.current }), mood: 'sleepy' }
          : { text: t('luxHello.open', { n: s.current }), mood: 'wave' }
        : { text: t('luxHello.back'), mood: 'wave' };
  // the line is picked once per state, so it does not change on every render
  const [line, setLine] = useState(base);
  const stateKey = `${fresh}-${s.todayDone}-${s.current}`;
  useEffect(() => { setLine(base); setPoke(null); }, [stateKey, settings.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const onTap = () => {
    const moods: LuxMood[] = ['wow', 'love', 'party', 'cheer'];
    const n = (poke?.n ?? 0) + 1;
    setPoke({ n, text: t('luxHello.poke'), mood: moods[n % moods.length] });
    play(settings.sound, 'boing');
  };
  const now = poke ?? line;
  return (
    <LuxSay className="hh-lux" mood={now.mood} size={78} still={reduce} bubbleKey={poke ? `poke-${poke.n}` : stateKey} onTap={onTap} tapLabel={t('lux.role')}>
      <h1>{greeting}</h1>
      <p>{now.text}</p>
    </LuxSay>
  );
}

export function CourseCard({ topic, done }: { topic: Topic; done: number }) {
  const { t, lib } = useApp();
  const all = conceptsOf(topic);
  const minutes = all.reduce((s, c) => s + (lib?.catalog.concepts[c]?.estimated_minutes ?? 0), 0);
  return (
    <a className="course-card" href={href(`topic/${topic.id}`)} style={topicVars(topic.color)}>
      <div className="cover cover-frame"><Cover motif={topic.icon} color={topic.color} /></div>
      <div className="body">
        <strong>{topic.title}</strong>
        <span className="meta">{t('discover.concepts', { n: all.length })} · {minutes} {t('home.minShort')}</span>
        {done > 0 && <div className="progress-wrap"><div className="progress-bar" aria-label={`${done}/${all.length}`}><div style={{ width: `${(100 * done) / Math.max(1, all.length)}%` }} /></div></div>}
      </div>
    </a>
  );
}

function PathSlider({ active }: { active?: string }) {
  const { lib, t, settings, updateSettings } = useApp();
  const rail = useRef<HTMLDivElement>(null);
  const paths = lib?.catalog.paths ?? [];
  const index = paths.findIndex((p) => p.id === active);
  const previous = useRef(active);
  useEffect(() => {
    const row = rail.current;
    const item = row?.children[index] as HTMLElement | undefined;
    if (!row || !item) return;
    const animate = previous.current !== active && !prefersReducedMotion(settings);
    previous.current = active;
    row.scrollTo?.({ left: item.offsetLeft + (item.offsetWidth - row.clientWidth) / 2, behavior: animate ? 'smooth' : 'instant' });
  }, [index, active, settings.locale]);
  if (paths.length < 2) return null;
  const choose = (i: number) => {
    if (paths[i] && i !== index) updateSettings({ pathId: paths[i].id, startAt: null });
  };
  return (
    <div className="path-slider" role="group" aria-label={t('home.pickPath')}>
      <button className="icon-btn" disabled={index <= 0} aria-label={t('paths.previous')} onClick={() => choose(index - 1)}><ChevronLeft size={20} /></button>
      <div className="path-track" ref={rail}>
        {paths.map((p, i) => {
          const subject = SUBJECTS.find((area) => area === p.area);
          return (
            <button key={p.id} data-area={p.area} aria-pressed={i === index} onClick={() => choose(i)}
              onKeyDown={(e) => {
                const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? paths.length - 1 : null;
                if (next === null || !paths[next]) return;
                e.preventDefault();
                choose(next);
                (rail.current?.children[next] as HTMLElement)?.focus({ preventScroll: true });
              }}>
              <SubjectArt area={p.area} />{subject ? t(`area.${subject}`) : p.title}
            </button>
          );
        })}
      </div>
      <button className="icon-btn" disabled={index >= paths.length - 1} aria-label={t('paths.next')} onClick={() => choose(index + 1)}><ChevronRight size={20} /></button>
    </div>
  );
}

export function Paths() {
  const { t, lib, settings, updateSettings, progress, events } = useApp();
  if (!lib) return null;
  const active = settings.pathId ?? defaultPathId(lib.catalog, events);
  const topics = new Map(lib.catalog.topics.map((topic) => [topic.id, topic]));
  return (
    <main id="main" className="paths-page fade-in">
      <PageHeader title={t('paths.title')} sub={t('paths.hint')} back={() => navigate('', true)} />
      <div className="paths-grid">
        {lib.catalog.paths.map((p) => {
          const ids = p.topics.flatMap((id) => topics.get(id)?.units.flatMap((unit) => unit.concepts) ?? []);
          const done = ids.filter((id) => progress.completedConcepts.has(id)).length;
          return (
            <button key={p.id} className="path-option" data-area={p.area} aria-current={active === p.id} onClick={() => {
              if (p.id !== active) updateSettings({ pathId: p.id, startAt: null });
              navigate('', true);
            }}>
              <span className="path-picture"><SubjectArt area={p.area} /></span>
              <span className="path-details">
                <strong>{p.title}</strong>
                <span>{t('discover.pathMeta', { n: p.topics.length, done, total: ids.length })}</span>
                <span className="path-meter"><span style={{ width: 100 * done / Math.max(ids.length, 1) + '%' }} /></span>
              </span>
              {active === p.id ? <span className="path-current"><Icon name="check" size={16} /><span className="sr-only">{t('paths.active')}</span></span> : <Icon name="chevron" size={18} />}
            </button>
          );
        })}
      </div>
      <a className="btn quiet block" style={{ marginTop: 16 }} href={href('discover')}>{t('home.allCourses')} <Icon name="chevron" size={16} /></a>
    </main>
  );
}

const QUEST_ICONS: Record<string, string> = { solve: 'target', combo: 'flame', lesson: 'book', minutes: 'clock', xp: 'bolt', daily: 'puzzle', perfect: 'sparkles', review: 'review' };

/**
 * What else today has to offer, in at most three lines: reviews that are due, the puzzle of
 * the day and the daily quests (folded – they fill up on their own while learning).
 */
export function Today() {
  const { t, lib, settings, reviewItems } = useApp();
  const { quests, daily, dailyState } = useGamification();
  const [open, setOpen] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1180px)').matches);
  if (!lib) return null;
  const reduce = prefersReducedMotion(settings);
  const due = dueItems(reviewItems, new Date()).length;
  const topic = daily ? lib.catalog.topics.find((tp) => tp.id === daily.topicId) : null;
  const de = settings.locale.startsWith('de');
  const doneCount = quests.filter((q) => q.done).length;
  const startReview = () => {
    const session = buildReviewSession(reviewItems, new Date(), sessionSize(settings.dailyGoal));
    navigate(`practice/review/${session.map((s) => encodeURIComponent(s.itemId)).join(',')}`);
  };
  return (
    <section className="today-box" aria-labelledby="today-h">
      <h2 id="today-h" className="sr-only">{t('home.today')}</h2>
      {due > 0 && (
        <button type="button" className="today-row" onClick={startReview}>
          <span className="tr-ico tone-warn"><Icon name="review" size={19} /></span>
          <span className="tr-body"><strong>{t('home.reviewDue', { n: due })}</strong><span>{t('home.reviewFirst')}</span></span>
          <Icon name="chevron" size={18} className="faint" />
        </button>
      )}
      {daily && topic && (
        <a className="today-row" href={href('daily')} data-state={dailyState}>
          <span className={`tr-ico ${dailyState === 'solved' ? 'tone-ok' : 'tone-accent'}`}><Icon name={dailyState === 'solved' ? 'check' : 'puzzle'} size={19} strokeWidth={dailyState === 'solved' ? 2.6 : 1.9} /></span>
          <span className="tr-body"><strong>{t('daily.title')}</strong><span>{dailyState === 'open' ? t('daily.from', { topic: topic.title }) : dailyState === 'solved' ? t('daily.solved') : t('daily.revealed')}</span></span>
          {dailyState === 'open' ? <span className="tr-new">{t('home.new')}</span> : <Icon name="chevron" size={18} className="faint" />}
        </a>
      )}
      <button type="button" className="today-row" aria-expanded={open} aria-controls="quest-list" onClick={() => setOpen(!open)}>
        <span className="tr-ico ring"><Ring value={doneCount / Math.max(1, quests.length)} size={38} stroke={4}><Icon name={doneCount === quests.length ? 'gift' : 'target'} size={15} /></Ring></span>
        <span className="tr-body"><strong>{t('quests.title')}</strong><span>{doneCount === quests.length ? t('quests.all') : t('quests.progress', { done: doneCount, n: quests.length })}</span></span>
        <Icon name="down" size={18} className={`faint tr-fold ${open ? 'open' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul id="quest-list" className="quests" initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={reduce ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}>
            {quests.map((q) => (
              <li key={q.kind} className="quest" data-done={q.done}>
                <span className="q-ico"><Icon name={q.done ? 'check' : QUEST_ICONS[q.kind] ?? 'target'} size={15} strokeWidth={q.done ? 2.8 : 2} /></span>
                <span className="q-body">
                  <span className="q-t">{de ? q.title.de : q.title.en}</span>
                  <span className="progress-bar" aria-hidden="true"><div style={{ width: `${(100 * q.value) / q.target}%` }} /></span>
                </span>
                <span className="q-val tnum">{q.value}/{q.target}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </section>
  );
}
