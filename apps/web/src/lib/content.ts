/**
 * Loads content bundles: manifest → catalog → topic bundles (on demand).
 * Every file is checked against the SHA-256 in the manifest; the manifest
 * signature is verified when a public key is configured.
 */
import { groupOfStep, manifestPayload, type Catalog, type Concept, type ContentManifest, type Lesson, type Step, type TopicBundle, talkProblem } from '@lumen/engine';

const BASE = `${import.meta.env.BASE_URL}content/`;

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchText(path: string): Promise<string> {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
}

async function fetchVerified<T>(entry: { path: string; sha256: string }): Promise<T> {
  const text = await fetchText(entry.path);
  if ((await sha256Hex(text)) !== entry.sha256) throw new Error(`Integrity check failed: ${entry.path}`);
  return JSON.parse(text) as T;
}

async function verifySignature(m: ContentManifest, publicKeyB64: string): Promise<boolean> {
  if (!m.signature) return false;
  const raw = Uint8Array.from(atob(publicKeyB64), (c) => c.charCodeAt(0));
  const sig = Uint8Array.from(atob(m.signature.value), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'Ed25519' }, key, sig, new TextEncoder().encode(manifestPayload(m)));
}

/** Preserve the catalogue order and stable progress IDs when a language is incomplete. */
export function localiseCatalog(base: Catalog, pack: Catalog): Catalog {
  function overlay<T extends { id: string }>(original: T[], translated: T[]) {
    const byId = new Map(translated.map((item) => [item.id, item]));
    return original.map((item) => byId.get(item.id) ?? item);
  }
  return {
    ...base,
    locale: pack.locale,
    paths: overlay(base.paths, pack.paths),
    topics: overlay(base.topics, pack.topics),
    concepts: { ...base.concepts, ...pack.concepts },
    groups: { ...base.groups, ...pack.groups },
    skills: overlay(base.skills, pack.skills),
    placement: pack.placement ?? base.placement,
  };
}

export function contentLocale(catalog: Catalog, id: string): string {
  const meta = catalog.concepts[id];
  return meta?.locale ?? catalog.topics.find((tp) => tp.id === meta?.topicId)?.locale ?? catalog.locale;
}

export class ContentLibrary {
  readonly manifest: ContentManifest;
  readonly locale: string;
  readonly catalog: Catalog;
  private topics = new Map<string, Promise<TopicBundle>>();

  private constructor(manifest: ContentManifest, locale: string, catalog: Catalog) {
    this.manifest = manifest;
    this.locale = locale;
    this.catalog = catalog;
  }

  static async load(preferred: string): Promise<ContentLibrary> {
    const manifest = JSON.parse(await fetchText('manifest.json')) as ContentManifest;
    const pub = import.meta.env.VITE_LUMEN_PUBLIC_KEY;
    if (pub && !(await verifySignature(manifest, pub))) throw new Error('Invalid content signature');
    const locale = Object.hasOwn(manifest.locales, preferred) ? preferred : manifest.locales.en ? 'en' : Object.keys(manifest.locales)[0];
    const entry = manifest.locales[locale];
    const [catalog, base] = await Promise.all([
      fetchVerified<Catalog>(entry.catalog),
      entry.base ? fetchVerified<Catalog>(manifest.locales[entry.base].catalog) : null,
    ]);
    return new ContentLibrary(manifest, locale, base ? localiseCatalog(base, catalog) : catalog);
  }

  // Workbox precaches the raw files for offline use, and native apps ship them.
  // Only verify, parse and retain topics this learner actually opens.
  topic(topicId: string): Promise<TopicBundle> {
    let p = this.topics.get(topicId);
    if (!p) {
      const pack = this.manifest.locales[this.locale];
      const entry = pack.topics[topicId] ?? (pack.base && this.manifest.locales[pack.base].topics[topicId]);
      if (!entry) return Promise.reject(new Error(`Unbekanntes Topic ${topicId}`));
      p = fetchVerified<TopicBundle>(entry);
      p.catch(() => this.topics.delete(topicId));
      this.topics.set(topicId, p);
    }
    return p;
  }

  /** One lesson (a short part of an authored concept) by its id. */
  async concept(conceptId: string): Promise<Lesson> {
    const meta = this.catalog.concepts[conceptId];
    if (!meta) throw new Error(`Unbekanntes Concept ${conceptId}`);
    const bundle = await this.topic(meta.topicId);
    const c = bundle.concepts.find((x) => x.id === conceptId);
    if (!c) throw new Error(`Concept ${conceptId} fehlt im Bundle`);
    return c;
  }

  /** The lessons an authored concept was cut into, in learning order. */
  lessonsOf(group: string): string[] {
    return this.catalog.groups?.[group] ?? (this.catalog.concepts[group] ? [group] : []);
  }

  /** A step by its id (`concept/step`) together with the lesson that holds it now. */
  async step(stepId: string): Promise<{ step: Step; lesson: Lesson } | null> {
    for (const id of this.lessonsOf(groupOfStep(stepId))) {
      const lesson = await this.concept(id);
      const step = lesson.steps.find((s) => s.id === stepId);
      // a beat of a conversation comes back as the task it holds
      if (step) return { step: step.kind === 'talk' ? (talkProblem(step) ?? step) : step, lesson };
    }
    return null;
  }

  /** An authored concept put back together from its lessons (for the authoring preview). */
  async group(group: string): Promise<Concept | null> {
    const lessons = await Promise.all(this.lessonsOf(group).map((id) => this.concept(id)));
    if (!lessons.length) return null;
    const cards = lessons.flatMap((l) => l.srs?.cards_from ?? []);
    const { group: _g, depth: _d, part: _p, parts: _n, focus: _f, ...first } = lessons[0];
    return { ...first, id: group, estimated_minutes: lessons.reduce((s, l) => s + l.estimated_minutes, 0), steps: lessons.flatMap((l) => l.steps), srs: cards.length ? { cards_from: cards } : undefined };
  }
}
