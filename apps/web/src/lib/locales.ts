import { languages, type UiLocale } from '@lumen/engine';
export { languages, type UiLocale };
export const uiLocales = Object.keys(languages) as UiLocale[];
export const isUiLocale = (s: unknown): s is UiLocale => typeof s === 'string' && Object.hasOwn(languages, s);
export const isPrimary = (locale: string) => locale === 'en' || locale === 'de';

export function preferredLocale(tags: readonly string[]): UiLocale {
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (isUiLocale(base)) return base;
  }
  return 'en';
}
