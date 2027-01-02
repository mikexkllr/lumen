// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { initialState, referenceSolve, resolveProblem, talkProblem, type ContentManifest, type TopicBundle } from '@lumen/engine';
import { VIEWS, Visual } from '../src/widgets/index.tsx';
import { Markdown } from '../src/lib/markdown.tsx';

// The default suite also runs on clean checkouts, before the bundles have been built.
it.runIf(process.env.LUMEN_CHECK_BUNDLES === '1')('renders all released exercises and visuals', () => {
  const root = import.meta.dirname + '/../public/content/';
  const manifest: ContentManifest = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'));
  let views = 0, visuals = 0;
  const errors: string[] = [];
  for (const [locale, pack] of Object.entries(manifest.locales)) {
    for (const entry of Object.values(pack.topics)) {
      const { concepts }: TopicBundle = JSON.parse(readFileSync(root + entry.path, 'utf8'));
      for (const lesson of concepts) for (const s of lesson.steps) {
        try {
          const task = s.kind === 'talk' ? talkProblem(s) : s.kind === 'problem' ? s : undefined;
          const problem = task && resolveProblem(task, 0, locale);
          const visual = s.kind === 'talk' ? s.board : s.kind === 'explain' ? s.visual : problem?.visual;
          if (visual) {
            if (!renderToStaticMarkup(<Visual {...visual} locale={locale} />)) throw Error('empty graphic');
            visuals++;
          }
          if (problem) {
            const View = VIEWS[problem.widget.kind];
            const solution = referenceSolve(problem);
            if (!solution) throw Error('missing reference solution');
            for (const final of [false, true]) {
              const html = renderToStaticMarkup(<View params={problem.params} state={final ? solution.state : initialState(problem)}
                answer={final ? problem.answer : undefined} dispatch={() => {}} readOnly={final} locale={locale} />);
              // A chemical formula can contain Na followed by N and a subscript.
              if (!html || /\bNaN\b(?!<sub)/.test(html)) throw Error('invalid exercise output');
              views++;
            }
          }
          const texts = s.kind === 'talk' ? [s.say] : s.kind === 'explain' ? [s.body, s.reveal?.body] : [problem?.body, problem?.prompt, problem?.explanation];
          for (const text of texts) if (text) renderToStaticMarkup(<Markdown text={text} />);
        } catch (e) {
          errors.push(`${locale}/${s.id} ${String(e)}`);
        }
      }
    }
  }
  console.log(views, 'exercise views,', visuals, 'illustrations,', errors.length, 'errors');
  expect(views).toBeGreaterThan(0);
  expect(errors.slice(0, 20)).toEqual([]);
}, 240000);
