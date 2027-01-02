/**
 * Exercise the shipped lessons, including every translation and every generated
 * practice example. Run after npm run build:content with node scripts/check-learning.ts.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildTutorContext, checkProblem, initialState, referenceSolve, resolveProblem, ruleReply, talkProblem,
  type Catalog, type ContentManifest, type TopicBundle } from '@lumen/engine';
import { learnedChecks, lessonNote, lessonSupport, workedExamples } from '../apps/web/src/lib/scaffolding.ts';
import { parseTutorRequest } from '../apps/server/src/tutor.ts';

const dir = 'apps/web/public/content/';
const manifest: ContentManifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
function bundle<T>(entry: { path: string; sha256: string }): T {
  const text = readFileSync(dir + entry.path, 'utf8');
  if (createHash('sha256').update(text).digest('hex') !== entry.sha256) throw Error(entry.path);
  return JSON.parse(text);
}

let issues = 0;
const report = (where: string, reason: string) => {
  console.error(where, reason);
  issues++;
};
for (const [locale, pack] of Object.entries(manifest.locales)) {
  const catalog = bundle<Catalog>(pack.catalog);
  const seen = new Set<string>();
  let tasks = 0, examples = 0, recaps = 0, checks = 0;
  for (const entry of Object.values(pack.topics)) {
    const { concepts } = bundle<TopicBundle>(entry);
    const completed = new Set<string>();
    for (const lesson of concepts) {
      const id = locale + '/' + lesson.id;
      if (!catalog.concepts[lesson.id] || seen.has(lesson.id)) report(id, 'catalog mismatch');
      seen.add(lesson.id);
      if (!lesson.mode && !lesson.steps.some(s => s.kind === 'problem' && s.widget !== 'estimate')) report(id, 'no independent task');
      const support = lessonSupport(lesson, concepts);
      const recall = learnedChecks(lesson, concepts, completed);
      checks += recall.size;
      for (const step of lesson.steps) {
        const where = locale + '/' + step.id;
        const task = step.kind === 'talk' ? talkProblem(step) : step.kind === 'problem' ? step : null;
        if (!task) continue;
        tasks++;
        const aid = support.get(step.id);
        const note = lessonNote(aid?.idea);
        if (aid && !note) report(where, 'missing prior explanation');
        if (aid?.opening && note) recaps++;
        const original = resolveProblem(task, 0, locale);
        const practice = aid ? workedExamples(original) : [];
        examples += practice.length;
        for (const problem of [original, ...practice]) {
          const solution = referenceSolve(problem);
          if (!solution || !checkProblem(problem, solution.state).correct) report(where, 'invalid solution seed ' + problem.seed);
          const context = {
            ...buildTutorContext(problem, initialState(problem), { status: 'unanswered', attempts: 0, hintsShown: 0, lesson: lesson.title }),
            lessonNote: note,
          };
          const req = parseTutorRequest({ context, intent: 'explain-task', history: [] });
          if (typeof req === 'string') report(where, req);
          else if (!ruleReply(context, 'explain-task').trim()) report(where, 'empty tutor reply');
        }
      }
      completed.add(lesson.id);
    }
  }
  for (const id of Object.keys(catalog.concepts)) if (!seen.has(id)) report(locale + '/' + id, 'missing lesson');
  console.log(locale, seen.size, 'lessons,', tasks, 'tasks,', examples, 'practice variants,', recaps, 'opening recaps,', checks, 'recall checks');
}
console.log(issues, 'issues');
if (issues) process.exitCode = 1;
