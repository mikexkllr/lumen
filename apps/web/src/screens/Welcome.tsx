import { contentLocale } from '../lib/content.ts';
import { languages } from '../lib/locales.ts';
import { LanguageNote, LanguageSelect } from '../components/LanguageSelect.tsx';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Globe2, Heart, Play } from 'lucide-react';
import { SubjectArt, type Subject } from '../components/SubjectArt.tsx';
import { Icon, Logo } from '../components/ui.tsx';
import { ThemeToggle } from '../components/Appearance.tsx';
import { href, navigate } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { prefersReducedMotion } from '../lib/settings.ts';
import hero from '../art/lux.webp';
import './welcome.css';

const SampleLesson = lazy(() => import('./Player.tsx').then((m) => ({ default: m.SampleLesson })));

// Public samples use authored lessons, including the same visual, feedback and hints as the course.
// Look up the group (not the generated part id) so re-cutting a lesson keeps its link intact.
const SAMPLES: [Subject, string][] = [
  ['math', 'math.fractions.parts'], ['physics', 'sci.space.gravity'], ['world', 'world.banks.credit'],
  ['biology', 'bio.body.lungs'], ['cs', 'cs.code.sequence'],
  ['chemistry', 'sci.chemistry.ph'], ['logic', 'logic.classics.hanoi'],
  ['ai', 'ai.llm.next'], ['ee', 'ee.everyday.battery'], ['data', 'stats.data.mean'],
];

export function Welcome({ sample }: { sample?: string }) {
  const { t, lib, settings } = useApp();
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ first: true, last: false });
  const samples = SAMPLES.flatMap(([area, group]) => {
    const id = lib?.catalog.groups?.[group]?.[0] ?? group;
    const lesson = lib?.catalog.concepts[id];
    return lesson && lib ? [{ area, lesson, locale: contentLocale(lib.catalog, id) }] : [];
  });
  // Keep the original order within each language, placing translated examples first.
  samples.sort((a, b) => Number(b.locale === settings.locale) - Number(a.locale === settings.locale));
  const current = samples.find((s) => s.area === sample);
  const measure = () => {
    const el = rail.current;
    if (el) setEdges({ first: el.scrollLeft < 2, last: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  };
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [sample, lib]);
  const slide = (dir: number) => {
    const el = rail.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth, behavior: prefersReducedMotion(settings) ? 'instant' : 'smooth' });
  };
  if (current) return (
    <Suspense fallback={<div className="loading-screen"><Logo size={48} /></div>}>
      <SampleLesson key={current.lesson.id} id={current.lesson.id} area={current.area} />
    </Suspense>
  );

  return (
    <main className="welcome" id="main">
      <header className="welcome-top">
        <div className="brand"><Logo size={42} /><span>Lumen</span></div>
        <label className="language-picker">
          <Globe2 size={18} aria-hidden="true" />
          <span aria-hidden="true">{languages[settings.locale]}</span>
          <span aria-hidden="true" className="short">{settings.locale.toUpperCase()}</span>
          <Icon name="down" size={15} />
          <LanguageSelect />
        </label>
        <ThemeToggle />
        <a className="btn" href={href('login')}>{t('signin.title')}</a>
      </header>
      <LanguageNote />

      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-copy">
          <h1 id="welcome-title">{t('welcome.headline')}<br /><span>{t('welcome.second')}
            <svg viewBox="0 0 310 20" fill="none" preserveAspectRatio="none" aria-hidden="true">
              <path d="M3 16Q124 -9 304 9Q311 11 306 15Q160 6 6 20Q-2 20 3 16Z" fill="#ffbf35" />
            </svg>
          </span></h1>
          <p>{t('app.tagline')}</p>
          <button type="button" className="btn primary lg" onClick={() => navigate('onboarding')}>{t('welcome.start')} <Icon name="arrow" className="arrow" size={21} strokeWidth={2.5} /></button>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <svg viewBox="0 0 600 400" fill="none">
            <g className="night-sky" fill="#ece7ff">
              <path d="M75 83q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M423 31q1 7 6 8-5 1-6 7-1-6-6-7 5-1 6-8M569 197q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11M458 346q1 7 6 8-5 1-6 8-1-7-6-8 5-1 6-8" />
              <circle cx="27" cy="254" r="2" /><circle cx="180" cy="39" r="1.7" /><circle cx="52" cy="78" r="1.6" />
              <circle cx="64" cy="360" r="2" /><circle cx="546" cy="166" r="2.3" /><circle cx="393" cy="50" r="1.8" />
              <circle cx="140" cy="117" r="1.8" /><circle cx="570" cy="317" r="1.5" /><circle cx="478" cy="375" r="2.2" />
            </g>
            <ellipse cx="300" cy="199" rx="301" ry="118" transform="rotate(-20 300 199)" stroke="currentColor" strokeDasharray="5 8" strokeLinecap="round" strokeWidth="1.7" />
            <ellipse cx="300" cy="201" rx="246" ry="166" transform="rotate(19 300 201)" stroke="currentColor" />
          </svg>
          <img width="1260" height="840" src={hero} alt="" fetchPriority="high" />
        </div>
      </section>

      {samples.length > 0 && <section className="samples" aria-labelledby="samples-title">
        <div className="samples-head">
          <h2 id="samples-title">{t('welcome.try')}</h2>
          <span>{t('welcome.noAccount')}</span>
          {([-1, 1] as const).map((dir) => (
            <button type="button" key={dir} className="icon-btn" disabled={dir < 0 ? edges.first : edges.last} onClick={() => slide(dir)} aria-label={t(dir < 0 ? 'welcome.prev' : 'welcome.next')}>
              {dir < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
            </button>
          ))}
        </div>
        <div className="sample-list" ref={rail} key={lib?.locale} onScroll={measure}>
          {samples.map(({ area, lesson, locale }) => (
            <a key={area} className="sample" href={href(`welcome/${area}`)} data-area={area}>
              <SubjectArt area={area} />
              <span className="sample-play" aria-hidden="true"><Play size={15} fill="currentColor" /></span>
              <strong>{t(`areaLong.${area}`)}</strong>
              <span className="sample-name" lang={locale}>{lesson.title}</span>
              <span className="sample-time"><Icon name="clock" size={14} />{t('home.minutes', { n: lesson.estimated_minutes })}</span>
            </a>
          ))}
        </div>
      </section>}
      <footer className="welcome-foot">
        <span><Heart size={16} aria-hidden="true" />{t('welcome.privacy')}</span>
        <a href={href('legal/privacy')}>{t('legal.privacy')}</a>
      </footer>
    </main>
  );
}
