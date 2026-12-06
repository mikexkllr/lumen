import { useState } from 'react';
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

      <Badges />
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
