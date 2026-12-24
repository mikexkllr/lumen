import { LanguageNote, LanguageSelect } from '../components/LanguageSelect.tsx';
/**
 * Settings, away from the profile: a short list of what can be set, each on a page of its
 * own. The profile shows who you are and how far you have come; this is where the app is
 * adjusted.
 */
import { useEffect, useRef, useState } from 'react';
import type { LumenEvent } from '@lumen/engine';
import { Icon, Note, PageHeader, Segmented, Switch, useConfirm } from '../components/ui.tsx';
import { ThemePicker } from '../components/Appearance.tsx';
import { href, navigate } from '../lib/router.ts';
import { isKid, type Account } from '../lib/settings.ts';
import { useApp } from '../lib/store.tsx';
import { API_BASE } from '../lib/api.ts';
import { BYOK_PROVIDERS, isValidByok, providerLabel, testByok } from '../lib/byok.ts';
import { tutorStatus, type TutorStatusInfo } from '../lib/tutor.ts';
import { isNativeApp, requestReminderPermission } from '../lib/reminders.ts';
import { social, type PublicUser } from '../lib/social.ts';
import { useSocial } from '../lib/socialContext.tsx';
import { Avatar, errorText } from '../components/social.tsx';
import { SignInOptions } from '../components/SignIn.tsx';
import { PROVIDERS, type Linked } from '../lib/signIn.ts';
import type { TKey } from '../lib/i18n.ts';
import { Lux } from '../components/Lux.tsx';
import { play } from '../lib/sound.ts';
import { speak, stopSpeaking, useSpeaking, voiceInfo, type VoiceInfo } from '../lib/voice.ts';

export type SettingsSection = 'look' | 'learning' | 'sound' | 'lux' | 'community' | 'account' | 'about';

const SECTIONS: { id: SettingsSection; icon: string; adult?: boolean }[] = [
  { id: 'look', icon: 'eye' },
  { id: 'learning', icon: 'target' },
  { id: 'sound', icon: 'volume' },
  { id: 'lux', icon: 'robot', adult: true },
  { id: 'community', icon: 'users', adult: true },
  { id: 'account', icon: 'profile' },
  { id: 'about', icon: 'info' },
];

/** The settings: a list of sections, or one of them. */
export function SettingsScreen({ section }: { section?: string }) {
  const { t, settings } = useApp();
  const list = SECTIONS.filter((s) => !s.adult || !isKid(settings));
  const current = list.find((s) => s.id === section);
  if (!current) {
    return (
      <main id="main" className="fade-in">
        <PageHeader title={t('settings.title')} back="profile" />
        <nav className="list settings-menu" aria-label={t('settings.title')}>
          {list.map((s) => (
            <a key={s.id} className="list-row" href={href(`settings/${s.id}`)}>
              <span className="sm-ico"><Icon name={s.icon} size={18} /></span>
              <span className="sm-body"><span className="lbl">{t(`settings.s.${s.id}` as TKey)}</span><span className="hint">{t(`settings.s.${s.id}.hint` as TKey)}</span></span>
              <Icon name="chevron" size={17} className="faint" />
            </a>
          ))}
        </nav>
      </main>
    );
  }
  return (
    <main id="main" className="fade-in settings-page">
      <PageHeader title={t(`settings.s.${current.id}` as TKey)} back="settings" />
      {current.id === 'look' && <Look />}
      {current.id === 'learning' && <Learning />}
      {current.id === 'sound' && <Sound />}
      {current.id === 'lux' && <LuxSettings />}
      {current.id === 'community' && <CommunitySection />}
      {current.id === 'account' && <><AccountSection /><DataSection /></>}
      {current.id === 'about' && <About />}
    </main>
  );
}

function Look() {
  const { t, settings, updateSettings } = useApp();
  return (
    <>
      <ThemePicker />
      <div className="list">
        <div className="list-row language-row">
          <span className="lbl">{t('settings.language')}</span>
          <LanguageSelect className="input" />
          <LanguageNote />
        </div>
        <div className="list-row"><span className="lbl">{t('settings.fontSize')}</span><Segmented label={t('settings.fontSize')} value={settings.fontScale} options={[{ value: 0.9, label: 'S' }, { value: 1, label: 'M' }, { value: 1.15, label: 'L' }, { value: 1.3, label: 'XL' }]} onChange={(v) => updateSettings({ fontScale: v })} /></div>
      </div>
      <div className="list" style={{ marginTop: 12 }}>
        <Switch label={t('settings.motion')} checked={settings.reduceMotion === 'reduce'} onChange={(v) => updateSettings({ reduceMotion: v ? 'reduce' : 'system' })} />
        <Switch label={t('settings.contrast')} checked={settings.highContrast} onChange={(v) => updateSettings({ highContrast: v })} />
        <Switch label={t('settings.font')} checked={settings.hyperlegible} onChange={(v) => updateSettings({ hyperlegible: v })} />
      </div>
    </>
  );
}

function Learning() {
  const { t, settings, updateSettings } = useApp();
  return (
    <div className="list">
      <div className="list-row"><span className="lbl">{t('settings.dailyGoal')}</span><Segmented label={t('settings.dailyGoal')} value={settings.dailyGoal} options={[5, 10, 15, 20].map((m) => ({ value: m, label: `${m}′` }))} onChange={(v) => updateSettings({ dailyGoal: v })} /></div>
      <div className="list-row" style={{ flexWrap: 'wrap' }}><span className="lbl">{t('settings.depth')}</span><Segmented label={t('settings.depth')} value={settings.depth} options={([1, 2, 3] as const).map((d) => ({ value: d, label: t(`depth.name${d}`) }))} onChange={(v) => updateSettings({ depth: v })} /><span className="small faint" style={{ flexBasis: '100%' }}>{t('settings.depthNote')}</span></div>
      <Switch label={t('settings.interludes')} hint={t('settings.interludesHint')} checked={settings.interludes} onChange={(v) => updateSettings({ interludes: v })} />
      <ReminderRow />
    </div>
  );
}

/** Sounds, vibration and Lux's voice – with a way to hear each right here. */
function Sound() {
  const { t, settings, updateSettings } = useApp();
  const [info, setInfo] = useState<VoiceInfo | null>(null);
  const speaking = useSpeaking();
  useEffect(() => {
    if (settings.locale === 'en' || settings.locale === 'de') void voiceInfo().then(setInfo);
    else setInfo({ enabled: false, provider: null });
    return stopSpeaking;
  }, [settings.serverUrl, settings.locale]);
  return (
    <>
      <div className="list">
        <Switch label={t('settings.sound')} hint={t('settings.soundHint')} checked={settings.sound} onChange={(v) => { updateSettings({ sound: v }); play(v, 'correct', 2); }} />
        <Switch label={t('settings.haptics')} checked={settings.haptics} onChange={(v) => updateSettings({ haptics: v })} />
      </div>
      <div className="list" style={{ marginTop: 12 }}>
        <Switch label={t('settings.voice')} hint={t('settings.voiceHint')} checked={settings.voice} onChange={(v) => { if (!v) stopSpeaking(); updateSettings({ voice: v }); }} />
        <div className="list-pad voice-try">
          <Lux mood={speaking ? 'talk' : 'happy'} size={52} />
          <div className="vt-body">
            <span className="small muted">{info === null ? t('loading') : info.enabled ? t('settings.voiceCloud', { provider: info.provider ?? '' }) : t('settings.voiceDevice')}</span>
            <button type="button" className="btn small" onClick={() => (speaking ? stopSpeaking() : speak(t('settings.voiceSample'), { locale: settings.locale }))}>
              <Icon name={speaking ? 'stop' : 'volume'} size={15} /> {t(speaking ? 'guide.stop' : 'settings.voiceTry')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function LuxSettings() {
  const { t, settings, updateSettings } = useApp();
  return (
    <>
      <div className="list">
        <Switch label={t('settings.tutor')} hint={`${t('settings.tutorHint')}${settings.tutor !== false && !settings.tutorConsent ? ` ${t('tutor.consentOff')}` : ''}`} checked={settings.tutor !== false} onChange={(v) => updateSettings(v ? { tutor: true } : { tutor: false, tutorConsent: false })} />
      </div>
      <LuxModelSection />
    </>
  );
}

function About() {
  const { t } = useApp();
  return (
    <div className="list">
      <div className="list-pad small muted">{t('settings.aboutText')}</div>
      <a className="list-row" href={href('preview')}><span className="lbl">{t('settings.author')}</span><Icon name="chevron" size={17} className="faint" /></a>
      <a className="list-row" href={href('legal/privacy')}><span className="lbl">{t('legal.privacy')}</span><Icon name="chevron" size={17} className="faint" /></a>
      <a className="list-row" href={href('legal/terms')}><span className="lbl">{t('legal.terms')}</span><Icon name="chevron" size={17} className="faint" /></a>
      <a className="list-row" href={href('legal/imprint')}><span className="lbl">{t('legal.imprint')}</span><Icon name="chevron" size={17} className="faint" /></a>
    </div>
  );
}

function LuxModelSection() {
  const { t, settings, updateSettings } = useApp();
  const b = settings.tutorByok;
  const [info, setInfo] = useState<TutorStatusInfo | null | undefined>(undefined);
  const [mode, setMode] = useState<'server' | 'own'>(b ? 'own' : 'server');
  const [provider, setProvider] = useState<string>(b ? (BYOK_PROVIDERS.find((p) => p.url && p.url === b.url)?.id ?? 'custom') : 'openrouter');
  const [url, setUrl] = useState(b?.url ?? '');
  const [model, setModel] = useState(b?.model ?? '');
  const [key, setKey] = useState(b?.key ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void tutorStatus().then(setInfo);
  }, [settings.serverUrl]);
  const cfg = { url: provider === 'custom' ? url.trim() : BYOK_PROVIDERS.find((p) => p.id === provider)!.url, model: model.trim(), key: key.trim() };
  const save = async () => {
    setMsg(null);
    if (!isValidByok(cfg)) return setMsg(t('byok.invalid'));
    setBusy(true);
    const status = await testByok(cfg);
    setBusy(false);
    if (status === null) {
      updateSettings({ tutorByok: cfg, tutorConsent: true });
      setMsg(t('byok.saved', { model: cfg.model }));
    } else setMsg(status === 0 ? t('byok.failedNet') : status === 401 || status === 403 ? t('byok.failedKey', { status }) : status === 404 || status === 400 ? t('byok.failedModel', { status }) : t('byok.failed', { status }));
  };
  const remove = () => {
    updateSettings({ tutorByok: null });
    setKey('');
    setMsg(t('byok.removed'));
  };
  return (
    <section className="settings-group" aria-labelledby="byok-h">
      <h2 id="byok-h">{t('byok.title')}</h2>
      <div className="list">
        <div className="list-row">
          <Segmented label={t('byok.title')} value={mode} options={[{ value: 'server', label: t('byok.server') }, { value: 'own', label: t('byok.own') }]} onChange={(v) => { setMode(v); if (v === 'server' && b) remove(); }} />
        </div>
        {settings.tutor === false && <div className="list-pad small faint">{t('byok.tutorOff')}</div>}
        {mode === 'server' ? (
          <div className="list-pad small muted">{info === undefined ? t('loading') : info?.model ? t('byok.serverModel', { model: info.model }) : t('byok.serverNone')}</div>
        ) : (
          <div className="list-pad stack">
            <span className="small muted">{t('byok.intro')}</span>
            <Segmented label={t('byok.provider')} value={provider} options={BYOK_PROVIDERS.map((p) => ({ value: p.id as string, label: p.label || t('byok.other') }))} onChange={(v) => setProvider(String(v))} />
            {provider === 'custom' && (
              <div className="field"><label htmlFor="byok-url">{t('byok.url')}</label><input id="byok-url" className="input" type="url" autoCapitalize="none" spellCheck={false} placeholder="https://…/v1" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
            )}
            <div className="field"><label htmlFor="byok-model">{t('byok.model')}</label><input id="byok-model" className="input" autoCapitalize="none" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value)} /><span className="small faint">{t('byok.modelHint')}</span></div>
            <div className="field"><label htmlFor="byok-key">{t('byok.key')}</label><input id="byok-key" className="input" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /></div>
            <p className="small faint" style={{ margin: 0 }}>{t('byok.note', { provider: cfg.url ? providerLabel(cfg.url) : t('byok.provider') })}</p>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn primary small" disabled={busy} onClick={() => void save()}>{busy ? t('loading') : t('byok.save')}</button>
              {b && <button className="btn small" onClick={remove}>{t('byok.remove')}</button>}
            </div>
          </div>
        )}
        {msg && <div className="list-pad"><Note role="status">{msg}</Note></div>}
      </div>
    </section>
  );
}


function ReminderRow() {
  const { t, settings, updateSettings } = useApp();
  const [denied, setDenied] = useState(false);
  const native = isNativeApp();
  const set = async (value: string) => {
    updateSettings({ reminder: value || null });
    setDenied(value ? native && !(await requestReminderPermission()) : false);
  };
  const note = !native ? t('reminder.webOnly') : denied ? t('reminder.denied') : settings.reminder ? t('reminder.on', { time: settings.reminder }) : t('settings.reminderNote');
  return (
    <label className="switch-row">
      <span><span className="lbl" style={{ fontWeight: 550 }}>{t('settings.reminder')}</span><span className="small faint" style={{ display: 'block' }} role={denied ? 'alert' : undefined}>{note}</span></span>
      <span className="row" style={{ gap: 4 }}>
        <input className="input" type="time" value={settings.reminder ?? ''} onChange={(e) => void set(e.target.value)} style={{ width: 120 }} disabled={!native && !settings.reminder} />
        {settings.reminder && <button type="button" className="icon-btn" aria-label={t('onb.reminder.none')} onClick={() => void set('')}><Icon name="close" size={16} /></button>}
      </span>
    </label>
  );
}


function CommunitySection() {
  const { t, updateSettings } = useApp();
  const confirm = useConfirm();
  const { active, conn, me } = useSocial();
  const [blocked, setBlocked] = useState<PublicUser[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const p = me.data?.profile;
  const setLeagues = async (leagues: boolean) => {
    if (!conn || !p) return;
    try {
      await social.saveProfile(conn, { handle: p.handle, name: p.name, avatar: p.avatar, leagues });
      me.reload();
    } catch (e) {
      setMsg(errorText(t, e));
    }
  };
  return (
    <section className="settings-group" aria-labelledby="com-h">
      <h2 id="com-h">{t('settings.community')}</h2>
      <div className="list">
        {!active ? (
          <div className="list-pad stack">
            <span className="small muted">{t('settings.communityOff')}</span>
            <a className="btn primary" href={href('community')}>{t('social.join')} <Icon name="arrow" size={17} className="arrow" /></a>
          </div>
        ) : (
          <>
            {p && (
              <a className="list-row" href={href(`u/${p.id}`)}>
                <span className="row" style={{ gap: 12 }}><Avatar avatar={p.avatar} size={36} /><span><strong>{p.name}</strong><span className="small faint" style={{ display: 'block' }}>@{p.handle}</span></span></span>
                <Icon name="chevron" size={17} className="faint" />
              </a>
            )}
            <a className="list-row" href={href('community/edit')}><span className="lbl">{t('settings.editProfile')}</span><Icon name="chevron" size={17} className="faint" /></a>
            {p && <Switch label={t('social.setup.leagues')} hint={t('social.setup.leaguesHint')} checked={p.leagues} onChange={setLeagues} />}
            <button className="list-row" onClick={async () => { try { setBlocked((await social.blocks(conn!)).blocked); } catch (e) { setMsg(errorText(t, e)); } }}>
              <span className="lbl">{t('settings.blocked')}</span><Icon name="ban" size={17} />
            </button>
            {blocked && blocked.map((u) => (
              <div key={u.id} className="list-row">
                <span className="row" style={{ gap: 10 }}><Avatar avatar={u.avatar} size={30} /> {u.name} <span className="small faint">@{u.handle}</span></span>
                <button className="btn small" onClick={async () => { await social.unblock(conn!, u.id); setBlocked(blocked.filter((x) => x.id !== u.id)); }}>{t('settings.unblock')}</button>
              </div>
            ))}
            <button className="list-row danger" onClick={async () => {
              if (!conn || !(await confirm({ title: t('settings.deleteSocial'), body: t('settings.deleteSocialConfirm'), confirm: t('settings.deleteSocial'), danger: true }))) return;
              try { await social.deleteProfile(conn); updateSettings({ social: null, communityName: null }); setMsg(t('settings.deleted')); } catch (e) { setMsg(errorText(t, e)); }
            }}>
              <span className="lbl">{t('settings.deleteSocial')}</span><Icon name="trash" size={17} />
            </button>
          </>
        )}
        {msg && <div className="list-pad"><Note role="status">{msg}</Note></div>}
      </div>
    </section>
  );
}


const VIA = { apple: 'account.viaApple', google: 'account.viaGoogle', email: 'account.viaEmail' } as const;

/** "Signed in with Apple", "… with Google and email": what is linked, else how this device signed in. */
export function signedInVia(linked: Linked | null, method: Account['method'], t: (k: TKey, v?: Record<string, string>) => string): string | null {
  const list = linked ? PROVIDERS.filter((p) => linked[p]) : [];
  if (list.length > 1) {
    const names = list.map((p) => t(`account.name.${p}` as TKey));
    return t('account.viaMany', { list: `${names.slice(0, -1).join(', ')} ${t('account.and')} ${names[names.length - 1]}` });
  }
  const one = list[0] ?? (method === 'code' ? null : method);
  return one ? t(VIA[one]) : null;
}


function AccountSection() {
  const { t, settings, signOut, deleteAccount } = useApp();
  const confirm = useConfirm();
  const acc = settings.account;
  const [linked, setLinked] = useState<Linked | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!acc) return null;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      navigate('welcome', true);
    } catch (e) {
      setMsg((e as Error).message === 'sync_failed' ? t('account.signOutOffline') : t('account.failed'));
    } finally {
      setBusy(false);
    }
  };
  const via = signedInVia(linked, acc.method, t);
  const custom = acc.serverUrl !== API_BASE;
  return (
    <section className="settings-group" aria-labelledby="acc-h">
      <h2 id="acc-h">{t('account.title')}</h2>
      <div className="list">
        <div className="list-row">
          <span className="row" style={{ gap: 10 }}><Icon name="done" size={18} /> <span className="lbl">{via ?? t('account.signedIn')}</span></span>
          {custom && <span className="small faint" style={{ wordBreak: 'break-all', textAlign: 'right' }}>{acc.serverUrl}</span>}
        </div>
        <div className="list-pad stack" style={{ gap: 8 }}>
          <span className="small faint">{linked && !PROVIDERS.some((p) => linked[p]) ? t('account.linkFirst') : t('signin.linkedTitle')}</span>
          <SignInOptions serverUrl={acc.serverUrl} token={acc.token} onLinked={setLinked} />
        </div>
        <button className="list-row" disabled={busy} onClick={async () => { if (await confirm({ title: t('account.signOut'), body: t('account.signOutConfirm'), confirm: t('account.signOut') })) void run(signOut); }}>
          <span className="lbl">{t('account.signOut')}</span><Icon name="logout" size={17} />
        </button>
        <button className="list-row danger" disabled={busy} onClick={async () => { if (await confirm({ title: t('account.delete'), body: t('account.deleteConfirm'), confirm: t('account.delete'), danger: true })) void run(deleteAccount); }}>
          <span className="lbl">{t('account.delete')}</span><Icon name="trash" size={17} />
        </button>
        {msg && <div className="list-pad"><Note tone="bad" role="alert">{msg}</Note></div>}
      </div>
    </section>
  );
}


function DataSection() {
  const { t, events, replaceAllEvents } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ format: 'lumen-events', version: 1, exportedAt: new Date().toISOString(), events: events.map(({ synced: _s, ...e }) => e) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lumen-daten-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importData = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as { events?: LumenEvent[] };
      const evts = (data.events ?? []).filter((e) => e && typeof e.id === 'string' && typeof e.type === 'string' && typeof e.ts === 'number');
      await replaceAllEvents(evts.map((e) => ({ ...e, synced: 0 as const })));
      setMsg(t('settings.imported', { n: evts.length }));
    } catch (e) {
      setMsg(String((e as Error).message));
    }
  };
  return (
    <section className="settings-group" aria-labelledby="data-h">
      <h2 id="data-h">{t('settings.data')}</h2>
      <div className="list">
        <button className="list-row" onClick={exportData}><span className="lbl">{t('settings.export')}</span><Icon name="download" size={17} /></button>
        <button className="list-row" onClick={() => file.current?.click()}><span className="lbl">{t('settings.import')}</span><Icon name="upload" size={17} /></button>
        <input ref={file} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importData(f); }} />
        {msg && <div className="list-pad"><Note role="status">{msg}</Note></div>}
      </div>
    </section>
  );
}
