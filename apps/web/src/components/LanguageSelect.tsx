import { isPrimary, isUiLocale, languages, uiLocales } from '../lib/locales.ts';
import { useApp } from '../lib/store.tsx';

export function LanguageSelect({ className }: { className?: string }) {
  const { t, settings, updateSettings } = useApp();
  return (
    <select className={className} aria-label={t('settings.language')} value={settings.locale} onChange={(e) => {
      const locale = e.currentTarget.value;
      if (isUiLocale(locale)) updateSettings({ locale });
    }}>
      {uiLocales.map((code) => (
        <option key={code} value={code} lang={code}>{languages[code]}{isPrimary(code) ? '' : ' · β'}</option>
      ))}
    </select>
  );
}

export function LanguageNote() {
  const { settings, t } = useApp();
  if (isPrimary(settings.locale)) return null;
  return <p className="small muted language-note" role="status">{t('languages.partial')}</p>;
}
