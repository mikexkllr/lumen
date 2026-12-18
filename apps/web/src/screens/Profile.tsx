import { useState } from 'react';
import { addDays, dayKey, isActiveDay, LEVELS, levelIndex, type Topic } from '@lumen/engine';
import { SubjectArt, SUBJECTS } from '../components/SubjectArt.tsx';
import { topicVars } from '../components/art.tsx';
import { Icon } from '../components/ui.tsx';
import { href } from '../lib/router.ts';
import { isKid } from '../lib/settings.ts';
import { useApp } from '../lib/store.tsx';
import { TIER_COLORS, useGamification } from '../lib/gamify.ts';
import { useSocial } from '../lib/socialContext.tsx';
import { Avatar } from '../components/social.tsx';

/** Who you are and how far you have come. What can be set lives under the gear (screens/Settings.tsx). */
export function Profile() {
  const app = useApp();
  const { t, progress, settings } = app;
  const { me } = useSocial();
  const who = isKid(settings) ? undefined : me.data?.profile;
  const stats = [
    { icon: 'flame', v: progress.streak.current, l: t('home.streak'), tone: 'streak', to: 'streak' },
    { icon: 'bolt', v: progress.xpTotal, l: t('profile.xpTotal'), tone: 'accent' },
    { icon: 'done', v: progress.completedConcepts.size, l: t('profile.concepts'), tone: 'ok' },
  ];
  return (
    <main id="main" className="fade-in">
      <header className="profile-head">
        {who ? <Avatar avatar={who.avatar} size={60} /> : <span className="avatar" aria-hidden="true"><Icon name="profile" size={26} /></span>}
        <div className="ph-body">
          <h1 className="page-title">{who?.name ?? settings.communityName ?? t('profile.title')}</h1>
          <p className="muted small">{who ? `@${who.handle}` : t('profile.local')}</p>
        </div>
        <a className="icon-btn settings-link" href={href('settings')} aria-label={t('settings.title')} title={t('settings.title')}><Icon name="settings" size={22} /></a>
      </header>
      <LevelCard />

      <section aria-labelledby="stats-h">
        <h2 id="stats-h" className="sr-only">{t('profile.stats')}</h2>
        <div className="stat-grid">
          {stats.map((s) => {
            const body = <><span className={`si tone-${s.tone}`}><Icon name={s.icon} size={17} /></span><strong>{s.v}</strong><span>{s.l}</span></>;
            return s.to ? <a className="stat-tile" key={s.l} href={href(s.to)}>{body}</a> : <div className="stat-tile" key={s.l}>{body}</div>;
          })}
        </div>
      </section>

      <Week />
      <Subjects />
      <Badges />
      <Activity />
    </main>
  );
}

function LevelCard() {
  const { t } = useApp();
  const { level } = useGamification();
  return (
    <section className="level-card big" aria-label={t('level.label', { n: level.level })}>
      <div className="lv-row">
        <span className="lv-badge"><span>{level.level}</span></span>
        <span style={{ flex: 1 }}>
          <strong>{t('level.label', { n: level.level })}</strong>
          <span className="small faint" style={{ display: 'block' }}>{t('level.toNext', { xp: level.span - level.inLevel, n: level.level + 1 })}</span>
        </span>
      </div>
      <div className="lv-bar" aria-hidden="true"><div style={{ width: `${level.progress * 100}%` }} /></div>
    </section>
  );
}

/** Badges, earned ones first; the long tail stays folded until asked for. */
function Badges() {
  const { t, settings } = useApp();
  const { achievements } = useGamification();
  const [all, setAll] = useState(false);
  const de = settings.locale.startsWith('de');
  const unlocked = achievements.filter((a) => a.unlocked).length;
  const sorted = [...achievements].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.value / b.def.target - a.value / a.def.target);
  return (
    <section aria-labelledby="badges-h">
      <div className="sub-head"><h2 id="badges-h">{t('badges.title')} · {unlocked}/{achievements.length}</h2></div>
      <div className={`badge-grid ${all ? '' : 'collapsed'}`} id="badge-grid">
        {sorted.map((a) => (
          <div key={a.def.id} className={`badge-tile ${a.unlocked ? 'on' : ''}`} title={de ? a.def.desc.de : a.def.desc.en}>
            <span className="medal" style={{ ['--tier' as string]: TIER_COLORS[a.def.tier] }}><Icon name={a.def.icon} size={20} strokeWidth={2.2} /></span>
            <strong>{de ? a.def.title.de : a.def.title.en}</strong>
            {a.unlocked ? <span className="tiny faint">{de ? a.def.desc.de : a.def.desc.en}</span> : (
              <span className="badge-progress" aria-label={`${a.value}/${a.def.target}`}><i style={{ width: `${(100 * a.value) / a.def.target}%` }} /></span>
            )}
          </div>
        ))}
      </div>
      {achievements.length > 6 && (
        <button type="button" className="btn small more-row" aria-expanded={all} aria-controls="badge-grid" onClick={() => setAll(!all)}>
          {all ? t('badges.less') : t('badges.all', { n: achievements.length })} <Icon name="down" size={15} />
        </button>
      )}
    </section>
  );
}

/** This week at a glance: XP per day (Monday first), active days marked, plus two plain facts. */
function Week() {
  const { t, progress, settings } = useApp();
  const now = new Date();
  const today = dayKey(now);
  const monday = addDays(today, -((now.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const xp = days.map((k) => progress.days[k]?.xp ?? 0);
  const most = Math.max(30, ...xp);
  const name = new Intl.DateTimeFormat(settings.locale, { weekday: 'short' });
  const label = (k: string) => name.format(new Date(`${k}T12:00:00`)).replace('.', '');
  const acc = progress.firstTryAccuracy;
  return (
    <section className="card week-card" aria-labelledby="week-h">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 id="week-h" className="card-title">{t('profile.week')}</h2>
        <span className="small faint"><strong className="tnum">{progress.xpThisWeek}</strong> XP</span>
      </div>
      <ol className="week-bars">
        {days.map((k, i) => (
          <li key={k} className={`${k === today ? 'today' : ''} ${k > today ? 'future' : ''} ${isActiveDay(progress.days[k]) ? 'active' : ''}`}>
            <span className="wb-xp tnum">{xp[i] > 0 ? xp[i] : ''}</span>
            <span className="wb-col" aria-hidden="true"><i style={{ height: `${xp[i] > 0 ? Math.max(6, (100 * xp[i]) / most) : 0}%`, animationDelay: `${i * 40}ms` }} /></span>
            <span className="wb-day">{label(k)}<span className="sr-only">: {xp[i]} XP</span></span>
          </li>
        ))}
      </ol>
      <p className="week-facts small muted">
        {t('profile.solved', { n: progress.problemsSolved })}
        {acc !== null && progress.problemsSolved >= 5 && <> · {t('profile.firstTry', { n: Math.round(acc * 100) })}</>}
      </p>
    </section>
  );
}

const WEEKS = 18;

/** For whoever asks: the last 18 weeks day by day – the darker, the more XP – and four personal bests, folded away. */
function Activity() {
  const { t, progress, settings } = useApp();
  const now = new Date();
  const today = dayKey(now);
  const monday = addDays(today, -((now.getDay() + 6) % 7));
  const start = addDays(monday, -7 * (WEEKS - 1));
  const weeks = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_u, d) => addDays(start, w * 7 + d)));
  const all = Object.entries(progress.days);
  if (!all.some(([, d]) => d.xp > 0)) return null;
  const top = Math.max(1, ...weeks.flat().map((k) => progress.days[k]?.xp ?? 0));
  const shade = (k: string) => {
    const xp = progress.days[k]?.xp ?? 0;
    return xp <= 0 ? 0 : Math.min(4, 1 + Math.floor((3.999 * xp) / top));
  };
  // XP per week (Monday first), for the best week
  const weekly = new Map<string, number>();
  for (const [k, d] of all) {
    const wd = (new Date(`${k}T12:00:00`).getDay() + 6) % 7;
    const mon = addDays(k, -wd);
    weekly.set(mon, (weekly.get(mon) ?? 0) + d.xp);
  }
  const bestWeek = Math.max(0, ...weekly.values());
  const seen = weeks.flat().filter((k) => k <= today && isActiveDay(progress.days[k])).length;
  const bestXp = Math.max(0, ...all.map(([, d]) => d.xp));
  const minutes = Math.round(all.reduce((s, [, d]) => s + (d.ms ?? 0), 0) / 60000);
  const time = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
  const month = new Intl.DateTimeFormat(settings.locale, { month: 'short' });
  // a month's name stands over the first week that begins in it
  const months = weeks.map((w, i) => (i === 0 || w[0].slice(5, 7) !== weeks[i - 1][0].slice(5, 7) ? month.format(new Date(`${w[0]}T12:00:00`)).replace('.', '') : ''));
  const records = [
    { v: String(progress.streak.longest), l: t('profile.longest') },
    { v: `${bestXp} XP`, l: t('profile.bestDay') },
    { v: time, l: t('profile.time') },
    { v: `${bestWeek} XP`, l: t('profile.bestWeek') },
  ];
  return (
    <details className="fold activity-fold">
      <summary>{t('profile.activity')} <Icon name="down" size={16} /></summary>
      <div className="activity-body">
        <a className="small faint" href={href('streak')}>{t('profile.activeDays', { n: seen })}</a>
        <div className="heat-months" aria-hidden="true">{months.map((m, i) => <span key={i}>{m}</span>)}</div>
        <div className="heat" role="img" aria-label={t('profile.heatAria', { weeks: WEEKS, n: seen })}>
          {weeks.map((w, i) => (
            <span className="heat-week" key={i}>
              {w.map((k) => <i key={k} data-l={shade(k)} className={k === today ? 'today' : k > today ? 'future' : undefined} title={k <= today ? `${new Date(`${k}T12:00:00`).toLocaleDateString(settings.locale)}: ${progress.days[k]?.xp ?? 0} XP` : undefined} />)}
            </span>
          ))}
        </div>
        <div className="heat-legend" aria-hidden="true">
          {t('profile.less')} {[0, 1, 2, 3, 4].map((l) => <i key={l} data-l={l} />)} {t('profile.more')}
        </div>
        <h3 className="sr-only">{t('profile.records')}</h3>
        <div className="record-grid">
          {records.map((r) => <div className="record" key={r.l}><strong>{r.v}</strong><span>{r.l}</span></div>)}
        </div>
      </div>
    </details>
  );
}

/** How far you are in each subject: lessons done and the stage you have reached on its zero-to-hero path. */
function Subjects() {
  const { t, lib, progress } = useApp();
  if (!lib) return null;
  const conceptsOf = (tp: Topic) => tp.units.flatMap((u) => u.concepts);
  const rows = SUBJECTS.map((a) => {
    const topics = lib.catalog.topics.filter((tp) => tp.area === a);
    const concepts = topics.flatMap(conceptsOf);
    const done = concepts.filter((c) => progress.completedConcepts.has(c)).length;
    const reached = Math.max(-1, ...topics.filter((tp) => conceptsOf(tp).some((c) => progress.completedConcepts.has(c))).map((tp) => levelIndex(tp.level)));
    const path = lib.catalog.paths.find((p) => p.area === a);
    return { a, total: concepts.length, done, reached, path };
  }).filter((r) => r.done > 0 && r.total > 0).sort((x, y) => y.done / y.total - x.done / x.total);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="subj-h">
      <div className="sub-head"><h2 id="subj-h">{t('profile.subjects')}</h2></div>
      <div className="subject-rows">
        {rows.map((r) => (
          <a key={r.a} className="course-row subject-row" href={href(`discover/${r.a}`)} style={topicVars(r.path?.color)}>
            <span className="mode-tile" data-area={r.a}><SubjectArt area={r.a} /></span>
            <span className="cr-body">
              <strong>{t(`areaLong.${r.a}` as 'areaLong.math')}</strong>
              <span>{t('stage.n', { n: r.reached + 1 })} · {t(`stage.${LEVELS[Math.max(0, r.reached)]}` as 'stage.Einstieg')}</span>
              <span className="sr-progress">
                <span className="sr-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, (100 * r.done) / r.total)}%` }} /></span>
                <span className="tnum">{t('profile.subjectDone', { done: r.done, total: r.total })}</span>
              </span>
            </span>
            <Icon name="chevron" size={16} />
          </a>
        ))}
      </div>
    </section>
  );
}
