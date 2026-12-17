/**
 * Dev-only content server: compiles the YAML sources on every request so
 * authors see changes immediately (live preview). Production builds use
 * `lumen build` output in public/content instead.
 */
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { canonicalJson, compileContent, splitBundles, type ContentManifest } from '@lumen/engine';
import { loadSourceFiles, sha256 } from '@lumen/cli';

export function lumenContent(): Plugin {
  const dir = resolve(process.env.LUMEN_CONTENT_DIR ?? resolve(import.meta.dirname, '../../content'));
  // One compile serves every request until a content file changes. The app asks for
  // all topic bundles at once at start-up; without sharing the running compile, each of
  // those ~160 requests started its own and the first screen took many seconds.
  let cache: Promise<Map<string, string>> | null = null;

  function compileAll(): Promise<Map<string, string>> {
    if (!cache) {
      const running = build();
      cache = running;
      running.catch(() => {
        if (cache === running) cache = null;
      });
    }
    return cache;
  }

  async function build(): Promise<Map<string, string>> {
    const sources = await loadSourceFiles(dir);
    const files = new Map<string, string>();
    const manifest: ContentManifest = { format: 'lumen-content', schema: '0.1', version: 'dev', generatedAt: new Date().toISOString(), locales: {} };
    for (const locale of ['de', 'en']) {
      const { course } = compileContent(sources, locale);
      const { catalog, topics } = splitBundles(course);
      const entry: ContentManifest['locales'][string] = { catalog: { path: '', sha256: '' }, topics: {} };
      for (const t of topics) {
        const json = JSON.stringify(t);
        const path = `${locale}/topics/${t.topicId}.json`;
        files.set(path, json);
        entry.topics[t.topicId] = { path, sha256: sha256(json) };
      }
      const cat = JSON.stringify(catalog);
      files.set(`${locale}/catalog.json`, cat);
      entry.catalog = { path: `${locale}/catalog.json`, sha256: sha256(cat) };
      manifest.locales[locale] = entry;
    }
    manifest.version = 'dev-' + sha256(canonicalJson(manifest.locales)).slice(0, 8);
    files.set('manifest.json', JSON.stringify(manifest));
    return files;
  }

  return {
    name: 'lumen-content',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(dir);
      // a lesson is saved as a German and an English file: reload once for both
      let reload: ReturnType<typeof setTimeout> | undefined;
      const changed = (file: string) => {
        if (!file.startsWith(dir) || !/\.ya?ml$/.test(file)) return;
        cache = null;
        clearTimeout(reload);
        reload = setTimeout(() => server.ws.send({ type: 'full-reload' }), 200);
      };
      for (const event of ['change', 'add', 'unlink'] as const) server.watcher.on(event, changed);
      server.middlewares.use('/content/', async (req, res, next) => {
        try {
          const files = await compileAll();
          const key = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''));
          const body = files.get(key);
          if (!body) return next();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(body);
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e));
        }
      });
    },
  };
}
