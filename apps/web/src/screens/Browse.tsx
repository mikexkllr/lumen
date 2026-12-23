/** Course page, catalogue (Kurse) and review tab. */
import { useMemo, useState } from 'react';
import { buildReviewSession, dueItems, LEVELS, levelIndex, nextDue, openMistakes, retrievability, sessionSize, type Topic } from '@lumen/engine';
import { Cover, topicVars } from '../components/art.tsx';
import { BackButton, Empty, Icon, PageHeader, relativeDay, Ring } from '../components/ui.tsx';
import { SubjectArt, SUBJECTS } from '../components/SubjectArt.tsx';
import { Lux } from '../components/Lux.tsx';
import { useGuideMode } from '../lib/guide.ts';
import { href, navigate } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { buildPath, CourseCard, defaultPathId, UnitList } from './Home.tsx';

export { SUBJECTS as SUBJECT_ORDER } from '../components/SubjectArt.tsx';

const conceptsOf = (tp: Topic) => tp.units.flatMap((u) => u.concepts);

// Disambiguate multiple articles at the same publisher without displaying a long raw path.
function sourceLabel(url: URL, others: URL[]) {
  const publisher = url.hostname.replace(/^www\./, '');
  if (!others.some((other) => other !== url && other.hostname === url.hostname)) return publisher;
  const slug = url.pathname.split('/').filter(Boolean).at(-1) ?? '';
  const label = slug.replace(/_en$|\.html?$/i, '').replace(/[-_]/g, ' ');
  return `${publisher} · ${label || others.indexOf(url) + 1}`;
}

export function TopicScreen({ topicId }: { topicId: string }) {
  const { t, lib, progress, events, settings } = useApp();
  const { mode: guide } = useGuideMode();
  const topic = lib?.catalog.topics.find((tp) => tp.id === topicId);
  if (!lib || !topic) return <main id="main"><Empty icon="search" action={<a className="btn primary" href={href('discover')}>{t('home.allCourses')}</a>}>{t('discover.none')}</Empty></main>;
  const all = conceptsOf(topic);
  const references = all.flatMap((id) => {
    const lesson = lib.catalog.concepts[id];
    const urls = lesson?.sources?.flatMap((source) => {
      try {
        const url = new URL(source);
        return url.protocol === 'https:' ? [url] : [];
      } catch {
        return [];
      }
    });
    return lesson?.part === 1 && urls?.length ? [{ id, title: lesson.title, urls }] : [];
  });
  const done = all.filter((c) => progress.completedConcepts.has(c)).length;
  const minutes = all.reduce((s, c) => s + (lib.catalog.concepts[c]?.estimated_minutes ?? 0), 0);
  const reviewed = new Set(events.flatMap((e) => (e.type === 'review_session_completed' && e.unitId ? [e.unitId] : [])));
  // Render this course's units with the same lesson states as on the home path.
  const fakePath = { ...lib.catalog, paths: [{ id: '__t', type: 'path', title: '', description: '', locale: 'de', topics: [topic.id] } as never] };
  const { units, next: nextOpen } = buildPath(fakePath, '__t', progress, null, reviewed, settings.depth);
  const next = nextOpen && !progress.completedConcepts.has(nextOpen) ? nextOpen : null;
  const prereq = topic.prerequisites.map((p) => lib.catalog.topics.find((x) => x.id === p)).filter(Boolean) as Topic[];
  const mistakes = openMistakes(events, { topicId: topic.id }).length;
  // the course after this one on its subject's path: where the way goes on
  const path = lib.catalog.paths.find((p) => p.area === topic.area && p.topics.includes(topic.id)) ?? lib.catalog.paths.find((p) => p.topics.includes(topic.id));
  const afterId = path?.topics[path.topics.indexOf(topic.id) + 1];
  const after = afterId ? lib.catalog.topics.find((tp) => tp.id === afterId) : undefined;
  return (
    <main id="main" style={topicVars(topic.color)} data-area={topic.area} className="fade-in topic-screen">
      <div className="topic-nav">
        <BackButton to={`discover/${topic.area}`} />
        <a href={href(`discover/${topic.area}`)}>{t(`areaLong.${topic.area}` as 'areaLong.math')}</a>
      </div>
      <div className="topic-head">
        <SubjectArt area={topic.area} />
        <p className="eyebrow">{t('stage.n', { n: levelIndex(topic.level) + 1 })} · {t(`stage.${topic.level}` as 'stage.Einstieg')}</p>
        <h1 className="display" style={{ marginTop: 8 }}>{topic.title}</h1>
        <p className="lead">{topic.description}</p>
        <p className="meta-line">{t('discover.concepts', { n: all.length })} · ≈ {minutes} {t('home.minShort')}</p>
        <div className="progress-line">
          <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={all.length} aria-valuenow={done} aria-label={`${done}/${all.length}`}>
            <div style={{ width: `${(100 * done) / Math.max(1, all.length)}%` }} />
          </div>
          <span className="tnum">{done}/{all.length}</span>
        </div>
        {prereq.length > 0 && (
          <p className="small muted">
            {t('topic.prereq')}: {prereq.map((p, i) => <span key={p.id}>{i > 0 && ', '}<a className="inline-link" href={href(`topic/${p.id}`)}>{p.title}</a></span>)}
          </p>
        )}
        {next && (
          <button className="btn primary lg block" onClick={() => navigate(`learn/${next}`)}>
            {done ? t('home.continue') : t('topic.start')} <Icon name="arrow" size={18} className="arrow" />
          </button>
        )}
      </div>
      {mistakes > 0 && (
        <section className="lux-review" style={{ margin: '4px 0 18px' }}>
          <Lux mood="idle" size={48} />
          <div className="lr-body">
            <strong>{t('mistakes.topicTitle')}</strong>
            <p>{t('mistakes.topicBody', { n: mistakes })}</p>
            <div className="lr-actions"><button className="btn primary" onClick={() => navigate(`mistakes/${topic.id}`)}><Icon name="chat" size={17} /> {t('mistakes.topicStart')}</button></div>
          </div>
        </section>
      )}
      {(guide === 'on' || guide === 'ask') && (
        <a className="course-row with-lux" href={href(`lux/${topic.id}`)}>
          <span className="mode-tile lux"><Lux size={36} still label="" /></span>
          <span className="cr-body"><strong>{t('studio.withLux')}</strong><span>{t('studio.withLuxSub')}</span></span>
          <Icon name="chevron" size={16} />
        </a>
      )}
      <UnitList topic={topic} units={units} />
      {after && (
        <section className="after-course">
          <div className="section-head"><h2>{t('path.after')}</h2></div>
          <a className="course-row" href={href(`topic/${after.id}`)} style={topicVars(after.color)}>
            <span className="thumb md"><Cover motif={after.icon} color={after.color} /></span>
            <span className="cr-body">
              <strong>{after.title}</strong>
              <span>{t('stage.n', { n: levelIndex(after.level) + 1 })} · {t('discover.concepts', { n: conceptsOf(after).length })} · ≈ {conceptsOf(after).reduce((sum, c) => sum + (lib.catalog.concepts[c]?.estimated_minutes ?? 0), 0)} {t('home.minShort')}</span>
            </span>
            <Icon name="chevron" size={16} />
          </a>
        </section>
      )}
      {references.length > 0 && (
        <details className="lesson-sources">
          <summary>{t('topic.sources')}</summary>
          {references.map(({ id, title, urls }) => (
            <div key={id}>
              <strong>{title}</strong>
              <ul>
                {urls.map((url) => (
                  <li key={url.href}>
                    <a href={url.href} target="_blank" rel="noopener noreferrer" className="inline-link">{sourceLabel(url, urls)}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
      <p className="license">{t('topic.license', { license: topic.license, authors: topic.authors.join(', ') })}</p>
    </main>
  );
}


/** Course catalogue: subjects overview, one zero-to-hero roadmap per subject, and search. */
export function Discover({ subject }: { subject?: string }) {
  const { t, lib, progress, settings, events } = useApp();
  const [q, setQ] = useState('');
  const area = subject && (SUBJECTS as readonly string[]).includes(subject) ? subject : 'all';
  const results = useMemo(() => {
    if (!lib) return [];
    const needle = q.trim().toLowerCase();
    return lib.catalog.topics
      .filter((tp) => area === 'all' || tp.area === area)
      .map((tp) => {
        const concepts = conceptsOf(tp).map((c) => lib.catalog.concepts[c]).filter(Boolean);
        const matches = needle ? concepts.filter((c) => (c.part ?? 1) === 1 && `${c.title} ${c.summary ?? ''}`.toLowerCase().includes(needle)) : [];
        const topicHit = !needle || `${tp.title} ${tp.description}`.toLowerCase().includes(needle);
        return { tp, matches, show: topicHit || matches.length > 0 };
      })
      .filter((r) => r.show);
  }, [lib, q, area]);
  if (!lib) return null;
  const catalog = lib.catalog;
  const active = settings.pathId ?? defaultPathId(catalog, events);
  const doneIn = (tp: Topic) => conceptsOf(tp).filter((c) => progress.completedConcepts.has(c)).length;
  const started = catalog.topics.filter((tp) => doneIn(tp) > 0 && doneIn(tp) < conceptsOf(tp).length);
  const searching = q.trim().length > 0;
  const subjects = SUBJECTS.filter((a) => catalog.topics.some((tp) => tp.area === a));
  const pathOf = (a: string) => catalog.paths.find((p) => p.area === a);
  // Courses of a subject in learning order: its path first, then anything not yet placed.
  const ordered = (a: string): Topic[] => {
    const p = pathOf(a);
    const inPath = (p?.topics ?? []).map((id) => catalog.topics.find((tp) => tp.id === id)).filter((tp): tp is Topic => !!tp);
    return [...inPath, ...catalog.topics.filter((tp) => tp.area === a && !inPath.includes(tp)).sort((x, y) => levelIndex(x.level) - levelIndex(y.level))];
  };
  const rank = new Map<string, number>();
  subjects.flatMap((a) => ordered(a)).forEach((tp, i) => rank.set(tp.id, i));
  const byRank = (a: Topic, b: Topic) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999);
  const go = (a: string) => {
    setQ('');
    navigate(a === 'all' ? 'discover' : `discover/${a}`);
    scrollTo({ top: 0 });
  };
  return (
    <main id="main" className="fade-in">
      {area === 'all' ? (
        <div className="discover-top">
          <PageHeader title={t('discover.title')} />
          <div className="search-field">
            <span className="ico"><Icon name="search" size={18} /></span>
            <label htmlFor="search" className="sr-only">{t('discover.search')}</label>
            <input id="search" type="search" placeholder={t('discover.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      ) : (
        <BackButton className="solo" to={() => go('all')} />
      )}

      {searching ? (
        <section>
          <div className="section-head"><h2>{t('discover.results')}</h2><span className="count">{results.length}</span></div>
          {results.length === 0 && <Empty icon="search">{t('discover.none')}</Empty>}
          <div className="course-grid">{[...results].sort((x, y) => byRank(x.tp, y.tp)).map(({ tp }) => <CourseCard key={tp.id} topic={tp} done={doneIn(tp)} />)}</div>
          {results.some((r) => r.matches.length) && (
            <>
              <div className="section-head"><h2>{t('discover.lessons')}</h2></div>
              <div className="course-rows">
                {results.flatMap((r) => r.matches.map((c) => (
                  <a key={c.id} className="course-row" href={href(`learn/${c.id}`)} style={topicVars(r.tp.color)}>
                    <span className="thumb md"><Cover motif={r.tp.icon} color={r.tp.color} /></span>
                    <span className="cr-body"><strong>{c.title}</strong><span>{r.tp.title}</span></span>
                    <Icon name="play" size={16} />
                  </a>
                )))}
              </div>
            </>
          )}
        </section>
      ) : area === 'all' ? (
        <>
          <a className="games-banner" href={href('games')}>
            <span className="gb-faces"><Icon name="game" size={29} /></span>
            <span className="gb-body"><strong>{t('game.all')}</strong><span>{t('game.banner', { n: Object.values(lib?.catalog.concepts ?? {}).filter((c) => c.mode === 'game').length })}</span></span>
            <Icon name="chevron" size={18} />
          </a>
          <section>
            <div className="section-head"><h2>{t('discover.subjects')}</h2></div>
            <div className="subject-grid">
              {subjects.map((a) => {
                const list = ordered(a);
                const p = pathOf(a);
                const concepts = list.flatMap(conceptsOf);
                const done = concepts.filter((c) => progress.completedConcepts.has(c)).length;
                return (
                  <button key={a} className="subject-card" data-area={a} aria-current={!!p && active === p.id} onClick={() => go(a)}>
                    <SubjectArt area={a} />
                    {!!p && active === p.id && <span className="sc-mine"><Icon name="check" size={16} strokeWidth={2.8} label={t('discover.isPath')} /></span>}
                    <strong>{t(`areaLong.${a}` as 'areaLong.math')}</strong>
                    <span className="sc-meta">{done > 0 ? t('discover.subjectDone', { done, total: concepts.length }) : t('discover.coursesN', { n: list.length })}</span>
                    {done > 0 && <span className="progress-bar" aria-hidden="true"><span style={{ width: `${100 * done / concepts.length}%` }} /></span>}
                  </button>
                );
              })}
            </div>
          </section>

          {started.length > 0 && (
            <section>
              <div className="section-head"><h2>{t('discover.inProgress')}</h2></div>
              <div className="shelf-row">{[...started].sort(byRank).map((tp) => <CourseCard key={tp.id} topic={tp} done={doneIn(tp)} />)}</div>
            </section>
          )}

        </>
      ) : (
        <Roadmap subject={area} topics={ordered(area)} doneIn={doneIn} />
      )}
    </main>
  );
}

/** One subject from zero to hero: stages in order, courses in order, the next course highlighted. */
function Roadmap({ subject, topics, doneIn }: { subject: string; topics: Topic[]; doneIn(tp: Topic): number }) {
  const { t, lib, settings, events, updateSettings } = useApp();
  const path = lib?.catalog.paths.find((p) => p.area === subject);
  const modes = topics.flatMap(conceptsOf).map((id) => lib?.catalog.concepts[id]?.mode);
  const games = modes.filter((mode) => mode === 'game').length;
  const guided = modes.filter((mode) => mode === 'lux').length;
  const firstOpen = topics.find((tp) => doneIn(tp) < conceptsOf(tp).length);
  const isMine = !!path && (settings.pathId ?? (lib && defaultPathId(lib.catalog, events))) === path.id;
  return (
    <section className="roadmap" data-area={subject} style={topicVars(path?.color)}>
      <div className="roadmap-head">
        <SubjectArt area={subject} />
        <div className="rh-body">
          <p className="eyebrow">{t(subject === 'world' ? 'home.path' : 'discover.roadmap')}</p>
          <h1>{t(`areaLong.${subject}` as 'areaLong.math')}</h1>
          {path?.description && <p className="muted">{path.description}</p>}
          <div className="roadmap-actions">
            {path && (
              <button className={`btn ${isMine ? '' : 'primary'}`} disabled={isMine} onClick={() => { updateSettings({ pathId: path.id, startAt: null }); navigate(''); }}>
                {isMine ? <><Icon name="check" size={17} /> {t('discover.isPath')}</> : <>{t('discover.usePath')} <Icon name="arrow" size={17} className="arrow" /></>}
              </button>
            )}
            {games > 0 && <a className="btn" href={href(`games/${subject}`)}><Icon name="game" size={18} />{t('game.all')} ({games})</a>}
            {guided > 0 && <a className="btn" href={href(`lux/area/${subject}`)}><Icon name="chat" size={18} />{t('stage.withLux')} ({guided})</a>}
          </div>
        </div>
      </div>
      <nav className="stage-jump" aria-label={t('discover.jump')}>
        {LEVELS.map((lvl, i) => topics.some((tp) => tp.level === lvl) && (
          <button type="button" key={lvl} onClick={() => {
            const heading = document.getElementById(`stage-${i}`);
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: 'start' });
          }}>
            <span>{i + 1}</span> {t(`stage.${lvl}` as 'stage.Einstieg')}
          </button>
        ))}
      </nav>
      <ol className="stages">
        {LEVELS.map((lvl, i) => {
          const list = topics.filter((tp) => tp.level === lvl);
          if (!list.length) return null;
          return (
            <li key={lvl} className="stage">
              <span className="stage-no"><span className="sr-only">{t('stage.n', { n: i + 1 })}</span><span aria-hidden="true">{i + 1}</span></span>
              <div className="stage-head">
                <div>
                  <h2 id={`stage-${i}`} tabIndex={-1}>{t(`stage.${lvl}` as 'stage.Einstieg')}</h2>
                  <p>{t(`stage.desc.${lvl}` as 'stage.desc.Einstieg')}</p>
                </div>
              </div>
              <div className="stage-courses">
                {list.map((tp) => <RoadCourse key={tp.id} topic={tp} done={doneIn(tp)} next={tp === firstOpen} />)}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RoadCourse({ topic, done, next }: { topic: Topic; done: number; next: boolean }) {
  const { t, lib } = useApp();
  const all = conceptsOf(topic);
  const complete = done >= all.length;
  const minutes = all.reduce((s, c) => s + (lib?.catalog.concepts[c]?.estimated_minutes ?? 0), 0);
  const state = complete ? 'done' : next ? 'next' : done > 0 ? 'started' : 'later';
  return (
    <a className="road-course" data-state={state} href={href(`topic/${topic.id}`)} style={topicVars(topic.color)}>
      <span className="thumb cover-frame"><Cover motif={topic.icon} color={topic.color} /></span>
      <span className="rc-body">
        <strong>{topic.title}</strong>
        <span className="meta">
          {t('discover.concepts', { n: all.length })} · {minutes} {t('home.minShort')}
          {next && <span className="next-tag"> · {done > 0 ? t('home.continue') : t('discover.nextUp')}</span>}
        </span>
        {done > 0 && !complete && <span className="progress-bar" aria-label={`${done}/${all.length}`}><span style={{ display: 'block', height: '100%', width: `${(100 * done) / all.length}%` }} /></span>}
      </span>
      <span className="rc-state" aria-label={complete ? t('discover.courseDone') : undefined}>
        <Icon name={complete ? 'check' : next ? 'play' : 'chevron'} size={16} strokeWidth={complete ? 3 : 2} />
      </span>
    </a>
  );
}

export function ReviewScreen() {
  const { t, lib, reviewItems, settings } = useApp();
  if (!lib) return null;
  const now = new Date();
  const due = dueItems(reviewItems, now);
  const nd = nextDue(reviewItems);
  const start = (ids: string[]) => navigate(`practice/review/${ids.map(encodeURIComponent).join(',')}`);
  const items = [...reviewItems.values()].sort((a, b) => retrievability(a, now) - retrievability(b, now));
  const byTopic = new Map<string, typeof items>();
  for (const it of items) byTopic.set(it.topicId, [...(byTopic.get(it.topicId) ?? []), it]);
  const avg = items.length ? Math.round((100 * items.reduce((s, it) => s + retrievability(it, now), 0)) / items.length) : 0;
  return (
    <main id="main" className="fade-in">
      <PageHeader back="" title={t('review.title')} sub={t('review.intro')} />
      <section className="continue-card" style={topicVars('#c2410c')}>
        <div className="cc-art cover-frame"><Cover motif="review" color="#c2410c" /></div>
        <div className="cc-body">
          {items.length === 0 ? (
            <>
              <h2>{t('review.emptyTitle')}</h2>
              <p className="cc-sum">{t('review.empty')}</p>
              <button className="btn primary lg" onClick={() => navigate('')}>{t('home.start')} <Icon name="arrow" size={18} className="arrow" /></button>
            </>
          ) : (
            <>
              <div className="row" style={{ gap: 14 }}>
                <Ring value={avg / 100} size={56} stroke={6} color="var(--ok)">{avg}%</Ring>
                <div>
                  <p className="eyebrow">{t('review.strength')}</p>
                  <h2>{due.length ? t('review.due', { n: due.length }) : t('review.none')}</h2>
                </div>
              </div>
              {!due.length && nd && <p className="cc-sum" style={{ marginTop: 8 }}>{t('review.next', { when: relativeDay(nd, now, t) })}</p>}
              <button className="btn primary lg" onClick={() => start(due.length ? buildReviewSession(reviewItems, now, sessionSize(settings.dailyGoal)).map((i) => i.itemId) : items.slice(0, 6).map((i) => i.itemId))}>
                {due.length ? t('review.start') : t('review.practice')} <Icon name="arrow" size={18} className="arrow" />
              </button>
            </>
          )}
        </div>
      </section>
      {items.length > 0 && <div className="section-head"><h2>{t('review.items')}</h2><span className="count">{items.length}</span></div>}
      <div className="stack">
        {[...byTopic.entries()].map(([tid, list]) => {
          const topic = lib.catalog.topics.find((tp) => tp.id === tid);
          return (
            <section key={tid} className="card" style={{ ...topicVars(topic?.color), padding: 16 }}>
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="thumb sm"><Cover motif={topic?.icon} color={topic?.color} /></span>
                <h3>{topic?.title}</h3>
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="stack">
                {/* one line per lesson: its cards share the title, so they are shown as one strength and a count */}
                {[...list.reduce((m, it) => { const k = lib.catalog.concepts[it.conceptId]?.title ?? it.conceptId; return m.set(k, [...(m.get(k) ?? []), it]); }, new Map<string, typeof list>()).entries()].map(([title, cards]) => {
                  const r = Math.round((100 * cards.reduce((sum, it) => sum + retrievability(it, now), 0)) / cards.length);
                  return (
                    <li key={title} className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
                      <span className="small" style={{ fontWeight: 550, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {title}
                        {cards.length > 1 && <span className="faint tnum" style={{ fontWeight: 500 }}> · {t('review.cards', { n: cards.length })}</span>}
                      </span>
                      <span className="row small" style={{ minWidth: 140, flex: 'none' }}>
                        <span className="progress-bar" style={{ flex: 1, ['--topic' as string]: r < 70 ? 'var(--warn)' : 'var(--ok)' }} aria-hidden="true"><div style={{ width: `${r}%` }} /></span>
                        <span aria-label={`${t('review.strength')} ${r} %`} className="tnum" style={{ fontWeight: 650, minWidth: '3.5ch', textAlign: 'right' }}>{r}%</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}
