import { useState } from 'react';
import { SignInOptions } from '../components/SignIn.tsx';
import { ServerPicker } from '../components/ServerPicker.tsx';
import { Icon } from '../components/ui.tsx';
import { Lux } from '../components/Lux.tsx';
import { ThemeToggle } from '../components/Appearance.tsx';
import { prefersReducedMotion } from '../lib/settings.ts';
import { apiBase } from '../lib/api.ts';
import { navigate } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { normalizeCode } from '../lib/sync.ts';
import { TermsNote } from './Onboarding.tsx';

/**
 * Sign in to an existing account (from the welcome screen), or – for someone who used Lumen
 * before sign-in became the way in – keep learning with the progress on this device.
 */
export function Login() {
  const { t, settings, updateSettings, signIn } = useApp();
  const returning = settings.onboarded;
  const [consent, setConsent] = useState(false);
  const kid = settings.age === 'u13' || settings.age === '13-15';
  return (
    <main className="onb login-page" id="main">
      <div className="onb-top">
        <button className="icon-btn" onClick={() => navigate('welcome', true)} aria-label={t('onb.back')}><Icon name="back" /></button>
        <ThemeToggle />
      </div>
      <div className="onb-body fade-in">
        <header>
          <Lux size={94} mood="wave" still={prefersReducedMotion(settings)} />
          <h1>{t('signin.heading')}</h1>
          <p className="sub">{t(returning ? 'signin.introLocal' : 'signin.intro')}</p>
        </header>
        {kid && (
          <label className="check-row top small consent-row">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {t('signin.parentConsent')}
          </label>
        )}
        <SignInOptions
          serverUrl={apiBase()}
          disabled={kid && !consent}
          onSignedIn={async (r) => {
            if (!r.token) return;
            await signIn({ serverUrl: apiBase(), token: normalizeCode(r.token), lastSync: null, cursor: 0, method: r.method });
            // A new account goes through onboarding (age, name); an existing one is ready.
            if (r.created && !returning) navigate('onboarding/interests', true);
            else {
              updateSettings({ onboarded: true });
              navigate('', true);
            }
          }}
        />
        <TermsNote />
        <div className="login-server"><ServerPicker /></div>
      </div>
    </main>
  );
}
