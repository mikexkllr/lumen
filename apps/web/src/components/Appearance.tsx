import { Check, MoonStar, Sun } from 'lucide-react';
import { useApp } from '../lib/store.tsx';
import { useResolvedTheme } from '../lib/theme.ts';
import { SubjectArt } from './SubjectArt.tsx';
import './appearance.css';

/** Quick switch in the app chrome. The settings page also offers automatic switching. */
export function ThemeToggle() {
  const { t, settings, updateSettings } = useApp();
  const dark = useResolvedTheme(settings.theme) === 'dark';
  const label = t(dark ? 'theme.toLight' : 'theme.toDark');
  return (
    <button className="icon-btn theme-toggle" type="button" aria-label={label} title={label}
      onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}>
      {dark ? <Sun size={21} aria-hidden="true" /> : <MoonStar size={20} aria-hidden="true" />}
    </button>
  );
}

export function ThemePicker() {
  const { t, settings, updateSettings } = useApp();
  return (
    <fieldset className="theme-picker">
      <legend className="sr-only">{t('settings.theme')}</legend>
      {(['system', 'light', 'dark'] as const).map((theme) => (
        <label key={theme} className="theme-choice">
          <input type="radio" name="theme" className="sr-only" value={theme} checked={settings.theme === theme}
            onChange={() => updateSettings({ theme })} />
          <span className="theme-preview" data-mode={theme} aria-hidden="true">
            <span className="theme-sky"><SubjectArt area="physics" /></span>
          </span>
          <span className="theme-label"><span className="theme-tick"><Check size={12} strokeWidth={3.5} aria-hidden="true" /></span>{t(`settings.theme.${theme}`)}</span>
        </label>
      ))}
    </fieldset>
  );
}
