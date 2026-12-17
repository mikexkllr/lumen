import { ConfirmProvider, Icon, Logo, Note, Ring } from './components/ui.tsx';
import { dueItems, resolveLesson, STUDIO_LEVELS, type StudioLevel } from '@lumen/engine';
import { Lux } from './components/Lux.tsx';
import { href, navigate, useRoute } from './lib/router.ts';
import { useApp } from './lib/store.tsx';
import { Discover, ReviewScreen, TopicScreen } from './screens/Browse.tsx';
import { Home } from './screens/Home.tsx';
import { Onboarding, Welcome } from './screens/Onboarding.tsx';
import { Profile } from './screens/Profile.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { Community, ProfileEdit, UserScreen } from './screens/Community.tsx';
import { Streak } from './screens/Streak.tsx';
import { Legal } from './screens/Legal.tsx';
import { Login } from './screens/Login.tsx';
import { useSocial } from './lib/socialContext.tsx';
import { isKid } from './lib/settings.ts';
import { useReminders } from './lib/reminders.ts';
import { hideSplash } from './lib/splash.ts';
import { lazy, Suspense, useEffect } from 'react';
import { setMonitoringContext, trackScreen } from './lib/monitoring.ts';

const Player = lazy(() => import('./screens/Player.tsx').then((m) => ({ default: m.Player })));
const Studio = lazy(() => import('./screens/Studio.tsx').then((m) => ({ default: m.Studio })));
const LuxHome = lazy(() => import('./screens/Studio.tsx').then((m) => ({ default: m.LuxHome })));
const Games = lazy(() => import('./screens/Games.tsx').then((m) => ({ default: m.Games })));
const GameGallery = lazy(() => import('./screens/Preview.tsx').then((m) => ({ default: m.GameGallery })));
const PreviewIndex = lazy(() => import('./screens/Preview.tsx').then((m) => ({ default: m.PreviewIndex })));
const PreviewConcept = lazy(() => import('./screens/Preview.tsx').then((m) => ({ default: m.PreviewConcept })));
const PreviewSounds = lazy(() => import('./screens/Preview.tsx').then((m) => ({ default: m.PreviewSounds })));
const PreviewFigures = lazy(() => import('./screens/Preview.tsx').then((m) => ({ default: m.PreviewFigures })));

const Loading = () => <main className="loading-screen"><Logo size={36} /></main>;

/**
 * Five places: learn, the courses, Lux, the community (16 and older) and the profile. Reviews
 * that are due show on the first of them – they are part of learning, not a place of their own.
 */
function useTabs(): { id: string; icon: string; label: string; badge?: number }[] {
  const { t, reviewItems, settings } = useApp();
  const { me } = useSocial();
  const due = dueItems(reviewItems, new Date()).length;
  const socialBadge = me.data ? me.data.unseen + me.data.requests : 0;
  return [
    { id: '', icon: 'learn', label: t('tab.learn'), badge: due },
    { id: 'discover', icon: 'discover', label: t('tab.discover') },
    { id: 'lux', icon: 'lux', label: 'Lux' },
    ...(isKid(settings) ? [] : [{ id: 'community', icon: 'trophy', label: t('tab.community'), badge: socialBadge }]),
    { id: 'profile', icon: 'profile', label: t('tab.profile') },
  ];
}

function TabBar({ active }: { active: string }) {
  const tabs = useTabs();
  const { t } = useApp();
  return (
    <div className="tabbar">
      <nav aria-label={t('nav.main')}>
        {tabs.map((tab) => (
          <a key={tab.id} href={href(tab.id)} aria-current={active === tab.id ? 'page' : undefined}>
            {tab.icon === 'lux' ? <span className="tab-lux"><Lux size={34} still label="" mood={active === 'lux' ? 'happy' : 'idle'} /></span> : <Icon name={tab.icon} size={23} strokeWidth={active === tab.id ? 2.3 : 1.9} />}
            {tab.label}
            {tab.badge ? <span className="badge" aria-label={`${tab.badge}`}>{tab.badge}</span> : null}
          </a>
        ))}
      </nav>
    </div>
  );
}

function Sidebar({ active }: { active: string }) {
  const tabs = useTabs();
  const { t, progress, settings } = useApp();
  const minutes = Math.floor(progress.minutesToday);
  return (
    <aside className="sidebar" aria-label={t('nav.sidebar')}>
      <a className="brand" href={href('')}><Logo size={30} /> Lumen</a>
      <nav aria-label={t('nav.main')} className="stack" style={{ gap: 2 }}>
        {tabs.map((tab) => (
          <a key={tab.id} className="side-link" href={href(tab.id)} aria-current={active === tab.id ? 'page' : undefined}>
            {tab.icon === 'lux' ? <span className="tab-lux"><Lux size={24} still label="" /></span> : <Icon name={tab.icon} size={19} />}
            {tab.label}
            {tab.badge ? <span className="badge">{tab.badge}</span> : null}
          </a>
        ))}
      </nav>
      <div className="side-foot">
        <div className="side-stat">
          <Ring value={minutes / settings.dailyGoal} size={38} stroke={4}>{minutes}</Ring>
          <div><strong>{t('home.goal')}</strong><span>{minutes} / {settings.dailyGoal} min</span></div>
        </div>
      </div>
    </aside>
  );
}

/** The app with its one confirmation dialog (signing out, leaving a lesson, deleting). */
export function App() {
  return <ConfirmProvider><Screens /></ConfirmProvider>;
}

function Screens() {
  const route = useRoute();
  const app = useApp();
  const { lib, contentError, t, settings, loaded, online } = app;
  const [head, a, b] = route;
  useReminders({ time: settings.reminder, today: app.today, streak: app.progress.streak.current, todayDone: app.progress.streak.todayDone, hasFriends: !!settings.social, locale: settings.locale, loaded });

  // The way in is signing in (Apple or an emailed code) and a short onboarding; legal pages and
  // the content preview stay reachable without an account.
  const signedIn = !!settings.account;
  useEffect(() => {
    if (!loaded) return;
    const open = ['legal', 'preview'];
    if (!signedIn) {
      if (![...open, 'welcome', 'onboarding', 'login'].includes(head ?? '')) navigate(settings.onboarded ? 'login' : 'welcome', true);
    } else if (!settings.onboarded) {
      if (![...open, 'onboarding', 'placement'].includes(head ?? '')) navigate('onboarding', true);
    } else if (['welcome', 'onboarding', 'login'].includes(head ?? '')) navigate('', true);
  }, [loaded, signedIn, settings.onboarded, head]);

  useEffect(() => {
    if ((lib && loaded) || contentError) hideSplash();
  }, [lib, loaded, contentError]);

  // Links from before lessons were cut short name the whole concept: go to its first open lesson.
  // Resolved once per link, so finishing that lesson does not jump on to the next one.
  useEffect(() => {
    if (head !== 'learn' || !a || !lib || !loaded) return;
    const lesson = resolveLesson(lib.catalog, a, app.progress.completedConcepts);
    if (lesson !== a) navigate(`learn/${lesson}`, true);
  }, [head, a, lib, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.scrollTo(0, 0);
    trackScreen(route);
  }, [route.join('/')]); // eslint-disable-line react-hooks/exhaustive-deps

  // what a crash report should know about the app state (nothing about the learner)
  useEffect(() => {
    setMonitoringContext({ locale: settings.locale, signedIn: signedIn, onboarded: settings.onboarded, kidsMode: isKid(settings), online, content: lib?.manifest?.version ?? 'loading', theme: settings.theme, ownLuxKey: !!settings.tutorByok });
  }, [settings.locale, signedIn, settings.onboarded, settings.age, online, lib, settings.theme, settings.tutorByok]); // eslint-disable-line react-hooks/exhaustive-deps

  if (contentError) {
    return (
      <main className="loading-screen" id="main">
        <div className="card" role="alert" style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: '1.25rem' }}>{t('error.content')}</h1>
          <p className="small muted" style={{ marginTop: 8 }}>{contentError}</p>
          <button className="btn primary" onClick={app.reloadContent}>{t('retry')}</button>
        </div>
      </main>
    );
  }
  if (!lib || !loaded) return <main className="loading-screen" id="main"><Logo size={40} /><span className="sr-only">{t('loading')}</span></main>;

  let screen: React.ReactNode;
  let tab: string | null = null;
  let wide = false;
  switch (head) {
    case 'welcome':
      return <Welcome />;
    case 'onboarding':
      return <Onboarding step={a} />;
    case 'login':
      return <Login />;
    case 'placement':
      return <Suspense fallback={<Loading />}><Player key="placement" mode={{ kind: 'placement' }} /></Suspense>;
    case 'daily':
      return <Suspense fallback={<Loading />}><Player key={`daily-${app.today}`} mode={{ kind: 'daily' }} /></Suspense>;
    case 'mistakes':
      return <Suspense fallback={<Loading />}><Player key={`m-${a}`} mode={{ kind: 'mistakes', topicId: a }} /></Suspense>;
    case 'learn':
      // a link that names a whole concept is being redirected to one of its lessons (see the effect above)
      if (a && !lib.catalog.concepts[a] && lib.catalog.groups?.[a]) return <Loading />;
      return <Suspense fallback={<Loading />}><Player key={`l-${a}`} mode={{ kind: 'lesson', conceptId: a }} /></Suspense>;
    case 'practice': {
      if (a === 'unit') {
        const topic = lib.catalog.topics.find((tp) => tp.units.some((u) => u.id === b));
        const unit = topic?.units.find((u) => u.id === b);
        const ids = (unit?.concepts ?? []).flatMap((c) => lib.catalog.concepts[c]?.srsCards ?? []);
        return <Suspense fallback={<Loading />}><Player key={`u-${b}`} mode={{ kind: 'review', itemIds: ids, unitId: b }} /></Suspense>;
      }
      const ids = (b ?? '').split(',').filter(Boolean).map(decodeURIComponent);
      return <Suspense fallback={<Loading />}><Player key={`r-${b}`} mode={{ kind: 'review', itemIds: ids }} /></Suspense>;
    }
    case 'studio':
      if (b && STUDIO_LEVELS.includes(a as StudioLevel)) return <Suspense fallback={<Loading />}><Studio key={`s-${a}-${b}`} level={a as StudioLevel} topic={decodeURIComponent(b)} course={route[3] ? lib.catalog.topics.find((tp) => tp.id === route[3])?.title : undefined} /></Suspense>;
      screen = <Suspense fallback={<p>{t('loading')}</p>}><LuxHome /></Suspense>;
      tab = 'lux';
      break;
    case 'lux':
      screen = <Suspense fallback={<p>{t('loading')}</p>}><LuxHome key={a ?? 'home'} course={a ? lib.catalog.topics.find((tp) => tp.id === a) : undefined} /></Suspense>;
      tab = 'lux';
      break;
    case 'games':
      screen = <Suspense fallback={<p>{t('loading')}</p>}><Games /></Suspense>;
      tab = 'discover';
      wide = true;
      break;
    case 'topic':
      screen = <TopicScreen topicId={a} />;
      tab = 'discover';
      break;
    case 'review':
      screen = <ReviewScreen />;
      tab = '';
      break;
    case 'settings':
      screen = <SettingsScreen section={a} />;
      tab = 'profile';
      break;
    case 'discover':
      screen = <Discover subject={a} />;
      tab = 'discover';
      wide = true;
      break;
    case 'profile':
      screen = <Profile />;
      tab = 'profile';
      break;
    case 'community':
      screen = a === 'edit' ? <ProfileEdit /> : <Community section={a} />;
      tab = 'community';
      break;
    case 'u':
      screen = <UserScreen key={a} refId={a ?? ''} />;
      tab = 'community';
      break;
    case 'streak':
      screen = <Streak />;
      tab = '';
      break;
    case 'legal':
      // Before signing in (links from the sign-in step) without the app's navigation.
      if (!signedIn) {
        return <div className="page standalone"><Legal page={a} back="welcome" /></div>;
      }
      screen = <Legal page={a} back="profile" />;
      tab = 'profile';
      break;
    case 'preview':
      screen = <Suspense fallback={<p>{t('loading')}</p>}>{a === 'sounds' ? <PreviewSounds /> : a === 'games' ? <GameGallery only={b} /> : a === 'figures' ? <PreviewFigures topicId={b} /> : a ? <PreviewConcept conceptId={a} /> : <PreviewIndex />}</Suspense>;
      tab = 'profile';
      wide = true;
      break;
    default:
      screen = <Home />;
      tab = '';
      wide = true;
  }
  return (
    <>
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); const m = document.getElementById('main'); if (m) { m.tabIndex = -1; m.focus(); } }}>{t('skip')}</a>
      <div className="shell">
        <Sidebar active={tab ?? ''} />
        <div className="main">
          <div className={`page ${wide ? 'wide' : ''}`}>
            {!online && <Note tone="warn" icon="offline" role="status" style={{ marginBottom: 14 }}>{t('offline')}</Note>}
            {screen}
          </div>
        </div>
      </div>
      <TabBar active={tab ?? ''} />
    </>
  );
}
