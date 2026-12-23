import { describe, expect, it } from 'vitest';
import { preferredLocale, uiLocales } from '../src/lib/locales.ts';
import { allKeys, rawString, translate } from '../src/lib/i18n.ts';

const variants = (v: string | readonly string[]) => (typeof v === 'string' ? [v] : [...v]);
const placeholders = (s: string) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));

describe('UI strings', () => {
  it('every key has a German and an English text', () => {
    const keys = allKeys();
    expect(keys.length).toBeGreaterThan(500);
    for (const k of keys) {
      for (const locale of ['de', 'en'] as const) {
        const v = rawString(locale, k);
        expect(v, `${locale} ${k}`).toBeDefined();
        for (const s of variants(v)) expect(s.trim(), `${locale} ${k}`).not.toBe('');
      }
    }
  });

  it('German and English use the same placeholders', () => {
    for (const k of allKeys()) {
      const de = variants(rawString('de', k)).map(placeholders);
      const en = variants(rawString('en', k)).map(placeholders);
      const all = (sets: Set<string>[]) => [...new Set(sets.flatMap((s) => [...s]))].sort();
      expect(all(en), k).toEqual(all(de));
    }
  });

  it('English has no German left in it', () => {
    for (const k of allKeys()) {
      for (const s of variants(rawString('en', k))) expect(s, k).not.toMatch(/[äöüß]|\b(und|der|die|das|Lektion(en)?|nicht|mit|für|oder|auf)\b/);
    }
  });

  it('says nothing about sync codes or using Lumen without an account', () => {
    for (const k of allKeys()) {
      for (const locale of ['de', 'en'] as const) {
        for (const s of variants(rawString(locale, k))) expect(s, `${locale} ${k}`).not.toMatch(/sync[- ]?code|Sync-Code|ohne (Account|Konto)|without an account|no account/i);
      }
    }
  });

  it('fills in variables and plural forms', () => {
    expect(translate('de', 'home.streakN', { n: 1 })).toBe('1 Tag in Folge');
    expect(translate('de', 'home.streakN', { n: 3 })).toBe('3 Tage in Folge');
    expect(translate('en', 'home.streakUnit', { n: 1 })).toBe('day in a row');
    expect(translate('en', 'level.toNext', { xp: 40, n: 2 })).toBe('40 XP to level 2');
    expect(translate('de', 'signin.codeSent', { email: 'a@b.de' })).toContain('a@b.de');
  });

  it('the sign-in terms sentence carries both links', () => {
    for (const locale of ['de', 'en'] as const) {
      const s = translate(locale, 'signin.terms');
      expect(s).toContain('{terms}');
      expect(s).toContain('{privacy}');
    }
  });
});

describe('partial languages', () => {
  it('recognises regional device tags in preference order and defaults to English', () => {
    expect(preferredLocale(['es-MX', 'de-DE'])).toBe('es');
    expect(preferredLocale(['xx', 'pt_BR'])).toBe('pt');
    expect(preferredLocale(['de-AT'])).toBe('de');
    expect(preferredLocale(['zh-Hans-CN'])).toBe('zh');
    expect(preferredLocale(['constructor', 'unknown'])).toBe('en');
    expect(preferredLocale([])).toBe('en');
  });

  it('uses the same placeholders in translated UI strings and English fallbacks', () => {
    const slots = (text: string | readonly string[]) => [...new Set(variants(text).flatMap((s) => [...placeholders(s)]))].sort();
    for (const key of allKeys()) {
      const expected = slots(rawString('en', key));
      for (const locale of uiLocales) expect(slots(rawString(locale, key)), `${locale} ${key}`).toEqual(expected);
    }
  });
});
