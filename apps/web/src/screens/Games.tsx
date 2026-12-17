/** Every game of the courses in one place: best stars, and straight back into a round. */
import { useMemo, useState } from 'react';
import { bestStars } from '@lumen/engine';
import { topicVars } from '../components/art.tsx';
import { Stars } from '../components/game.tsx';
import { Icon, PageHeader } from '../components/ui.tsx';
import { gameFace } from '../lib/gameFace.ts';
import { href } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { SUBJECT_ORDER } from './Browse.tsx';

export function Games() {
  const { t, lib, events, settings } = useApp();
  const [area, setArea] = useState<string>('all');
  const stars = useMemo(() => bestStars(events), [events]);
  const games = useMemo(() => {
    if (!lib) return [];
    const order = (a?: string) => SUBJECT_ORDER.indexOf(a as 'math');
    return [...lib.catalog.paths].sort((a, b) => order(a.area) - order(b.area)).flatMap((p) => p.topics.flatMap((tid) => {
      const tp = lib.catalog.topics.find((x) => x.id === tid);
      return (tp?.units ?? []).flatMap((u) => u.concepts).filter((c) => lib.catalog.concepts[c]?.mode === 'game').map((id) => ({ id, topic: tp!, area: tp!.area, meta: lib.catalog.concepts[id] }));
    }));
  }, [lib]);
  if (!lib) return null;
  const areas = SUBJECT_ORDER.filter((a) => games.some((g) => g.area === a));
  const list = area === 'all' ? games : games.filter((g) => g.area === area);
  const won = games.reduce((s, g) => s + (stars.get(g.id) ?? 0), 0);
  return (
    <main id="main" className="fade-in">
      <PageHeader back="discover" title={t('game.all')} sub={t('game.allSub', { n: won, total: games.length * 3 })} />
      <div className="lux-chips games-filter" role="group" aria-label={t('discover.subjects')}>
        {['all', ...areas].map((a) => <button key={a} type="button" className={`lux-chip ${area === a ? 'primary' : ''}`} aria-pressed={area === a} onClick={() => setArea(a)}>{a === 'all' ? t('discover.all') : t(`areaLong.${a}` as 'areaLong.math')}</button>)}
      </div>
      <div className="games-grid">
        {list.map((g) => (
          <a key={g.id} className="game-card" href={href(`learn/${g.id}`)} style={topicVars(g.topic.color)} lang={settings.locale}>
            <span className="gc-face" aria-hidden="true">{gameFace(g.meta.game)}</span>
            <strong>{g.meta.title}</strong>
            <span className="gc-course">{g.topic.title}</span>
            <Stars n={stars.get(g.id) ?? 0} size={17} />
          </a>
        ))}
      </div>
      {!games.length && <p className="muted"><Icon name="game" size={16} /> {t('discover.none')}</p>}
    </main>
  );
}
