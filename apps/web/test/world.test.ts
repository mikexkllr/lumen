import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { languageBundles, loadSourceFiles } from '@lumen/cli';
import { buildExplainContext, formatNumber, guideMessages, simCompute, tutorMessages } from '@lumen/engine';
import { contentLocale, localiseCatalog } from '../src/lib/content.ts';
import { uiLocales } from '../src/lib/locales.ts';

describe('World course and language packs', () => {
  const bundles = new Map<string, ReturnType<typeof languageBundles> extends Generator<infer B> ? B : never>();

  beforeAll(async () => {
    const files = (await loadSourceFiles(join(import.meta.dirname, '../../../content')))
      .filter(({ path }) => /topics[/\\]world-|paths[/\\]world\.|[/\\]skills\./.test(path));
    for (const bundle of languageBundles(files, undefined, { variantSamples: 6, fuzzRuns: 2 })) {
      bundles.set(bundle.locale, bundle);
    }
  }, 30_000);

  it('ships a native lesson for every selectable language and checks every translated task', () => {
    expect([...bundles.keys()].sort()).toEqual([...uiLocales].sort());
    for (const [locale, pack] of bundles) {
      expect(pack.issues.filter((i) => i.level !== 'info'), locale).toEqual([]);
      const lesson = pack.topics.flatMap((tp) => tp.concepts).find((c) => c.group === 'world.banks.credit');
      expect(lesson?.locale, locale).toBe(locale);
      if (locale === 'en' || locale === 'de') expect(pack.base).toBeUndefined();
      else expect(pack.base).toBe('en');
    }
  });

  it.each(['de', 'en', 'es', 'it'])('includes the entire path and preserves progress and review cards in %s', (locale) => {
    const { topics, catalog } = bundles.get(locale)!;
    const english = bundles.get('en')!.catalog;
    expect(catalog.paths.find((p) => p.id === 'path.world')?.topics).toHaveLength(6);
    expect(catalog.groups).toEqual(english.groups);
    expect(topics).toHaveLength(6);
    for (const lesson of topics.flatMap((topic) => topic.concepts)) {
      expect(lesson.locale, lesson.id).toBe(locale);
      expect(lesson.sources?.length).toBeGreaterThan(0);
      expect(catalog.concepts[lesson.id].srsCards).toEqual(english.concepts[lesson.id].srsCards);
      expect(catalog.concepts[lesson.id].problems).toBeGreaterThan(0);
    }
    expect(catalog.groups?.['world.global.lab']).toHaveLength(3);
  });

  it('inherits untouched topics once, while keeping the language of each lesson', () => {
    const base = bundles.get('en')!.catalog;
    const ja = bundles.get('ja')!;
    expect(ja.topics.map((tp) => tp.topicId)).toEqual(['world.banks']);
    expect(ja.catalog.paths).toEqual([]);
    const cat = localiseCatalog(base, ja.catalog);
    expect(cat.paths).toEqual(base.paths);
    expect(cat.groups).toEqual(base.groups);
    expect(contentLocale(cat, 'world.banks.credit')).toBe('ja');
    const [rates] = base.groups['world.banks.rates'];
    expect(contentLocale(cat, rates)).toBe('en');
    expect(cat.concepts[rates]).toBeDefined();
    expect(cat.concepts[rates]).toEqual(base.concepts[rates]);
    expect(cat.topics.find((tp) => tp.id === 'world.banks')?.locale).toBe('en');
    const [singapore] = base.groups['world.systems.singapore'];
    expect(cat.concepts[singapore].title).toEqual(base.concepts[singapore].title);
  });

  it('rejects unsafe output directory names before writing a language pack', () => {
    expect(() => [...languageBundles([], ['../outside'])]).toThrow('Invalid content locale');
    expect(() => [...languageBundles([{ path: 'a.yaml', text: 'type: path\nlocale: ../x' }])]).toThrow('Invalid content locale');
  });
});

it('prices the unhedged and forward legs in euros for both directions of the exchange rate', () => {
  const cost = (spot: number, hedged: number) => simCompute({ scene: 'fxHedge', controls: {} }, { spot, hedged });
  expect(cost(115, 70)).toEqual({ market: 1150, cost: 940 });
  expect(cost(75, 100)).toEqual({ market: 750, cost: 850 });
  expect(cost(110, 100).cost).toBe(850);
  expect(cost(90, 0).cost).toBe(900);
  expect(cost(85, 30).cost).toBe(850);
  expect(formatNumber(0.85, 'it')).toBe('0,85');
});

it('uses a known language name in Lux instructions even if a locale comes from an untrusted client', () => {
  const plan = (locale: string) => guideMessages({ v: 1, job: 'plan', topic: 'markets', locale, history: [] })[0].content;
  expect(plan('es-MX')).toContain('Spanish');
  expect(plan('ja')).toContain('Japanese');
  expect(plan('evil')).not.toContain('evil');
  const ctx = buildExplainContext('A price', { locale: 'pt' });
  expect(tutorMessages(ctx, [], 'Por quê?')[0].content).toContain('Answer in Portuguese');
});
