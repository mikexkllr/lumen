/** Every game of the courses in one place: best stars, and straight back into a round. */
import { useMemo, useState } from 'react';
import { bestStars } from '@lumen/engine';
import { Stars } from '../components/Stars.tsx';
import { Icon, PageHeader } from '../components/ui.tsx';
import { gameFace } from '../lib/gameFace.ts';
import { href, navigate } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { SUBJECTS, SubjectArt } from '../components/SubjectArt.tsx';
import { defaultPathId } from './Home.tsx';

export function Games({ subject }: { subject?: string }) {
  const { t, lib, events, settings } = useApp();
  const [picked, setPicked] = useState<string>();
  const stars = useMemo(() => bestStars(events), [events]);
  const games = useMemo(() => {
    if (!lib) return [];
    const order = (a?: string) => SUBJECTS.findIndex((subject) => subject === a);
    return [...lib.catalog.paths].sort((a, b) => order(a.area) - order(b.area)).flatMap((p) => p.topics.flatMap((tid) => {
      const tp = lib.catalog.topics.find((x) => x.id === tid);
      return (tp?.units ?? []).flatMap((u) => u.concepts).filter((c) => lib.catalog.concepts[c]?.mode === 'game').map((id) => ({ id, topic: tp!, area: tp!.area, meta: lib.catalog.concepts[id] }));
    }));
  }, [lib]);
  if (!lib) return null;
  const areas = SUBJECTS.filter((a) => games.some((g) => g.area === a));
  const area = areas.find((a) => a === subject) ?? 'all';
  const list = area === 'all' ? games : games.filter((g) => g.area === area);
  const won = list.reduce((s, g) => s + (stars.get(g.id) ?? 0), 0);
  const pathId = settings.pathId ?? defaultPathId(lib.catalog, events);
  const path = lib.catalog.paths.find((p) => p.id === pathId);
  const suggested = list.find((g) => g.id === picked)
    ?? list.find((g) => g.area === path?.area && !stars.get(g.id))
    ?? list.find((g) => !stars.get(g.id))
    ?? list.find((g) => stars.get(g.id) !== 3)
    ?? list[0];
  const others = list.filter((g) => g !== suggested);
  const best = suggested ? stars.get(suggested.id) ?? 0 : 0;
  return (
    <main id="main" className="fade-in games-page">
      <PageHeader back={area === 'all' ? 'discover' : `discover/${area}`} title={area === 'all' ? t('game.all') : `${t('game.all')} · ${t(`areaLong.${area}`)}`} sub={<span className="game-score"><Icon name="star" size={17} />{t('game.allSub', { n: won, total: list.length * 3 })}</span>} />
      <div className="lux-chips games-filter" role="group" aria-label={t('discover.subjects')}>
        {(['all', ...areas] as const).map((a) => (
          <button key={a} type="button" className={`lux-chip ${area === a ? 'primary' : ''}`} aria-pressed={area === a} onClick={() => { navigate(a === 'all' ? 'games' : `games/${a}`, true); setPicked(undefined); }}>
            {a === 'all' ? t('discover.all') : t(`areaLong.${a}`)}
          </button>
        ))}
      </div>
      {suggested && (
        <section className="game-pick" data-area={suggested.area} aria-labelledby="pick-title">
          <SubjectArt area={suggested.area} />
          <div aria-live="polite">
            <p className="pick-course">{suggested.topic.title}</p>
            <h2 id="pick-title">{suggested.meta.title}</h2>
            {best > 0 && <Stars n={best} />}
            <p>{suggested.meta.summary}</p>
          </div>
          <div className="pick-actions">
            <a className="btn primary" href={href(`learn/${suggested.id}`)}><Icon name="game" />{t('game.play')}</a>
            {others.length > 0 && <button className="btn" type="button" onClick={() => setPicked(others[Math.floor(Math.random() * others.length)].id)}>
              <Icon name="dice" />{t('game.shuffle')}
            </button>}
          </div>
        </section>
      )}
      {others.length > 0 && <h2 className="games-more">{t('game.more')}</h2>}
      <div className="games-grid">
        {others.map((g) => (
          <a key={g.id} className="game-card" href={href(`learn/${g.id}`)} data-area={g.area} lang={settings.locale}>
            <span className="gc-top">
              <span className="gc-face" aria-hidden="true">{gameFace(g.meta.game)}</span>
              <Stars n={stars.get(g.id) ?? 0} size={16} />
            </span>
            <strong>{g.meta.title}</strong>
            <span className="gc-course">{g.topic.title}</span>
          </a>
        ))}
      </div>
      {!games.length && <p className="muted"><Icon name="game" size={16} /> {t('discover.none')}</p>}
    </main>
  );
}
