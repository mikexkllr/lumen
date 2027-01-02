import { flipWidget, recallCheck, recallPool, type RecallCheck, resolveNumber, resolveProblem, type Lesson, type ResolvedProblem, type Step } from '@lumen/engine';

type Idea = Extract<Step, { kind: 'explain' }>;
export interface Support {
  idea?: Idea;
  opening: boolean;
  firstCalculation: boolean;
}

export function recapCards(idea?: Idea) {
  if (idea?.visual?.widget !== 'flip') return [];
  const parsed = flipWidget.params.safeParse(idea.visual.params);
  return parsed.success ? parsed.data.cards : [];
}

export function lessonNote(idea?: Idea) {
  if (!idea) return undefined;
  const cards = recapCards(idea).map(({ front, back }) => `${front} — ${back}`);
  return [idea.body, idea.reveal?.body, ...cards].filter(Boolean).join(' ').slice(0, 550);
}

/** Carry the last explanation across cuts. Optional tiers must work without other optional tiers. */
export function lessonSupport(lesson: Lesson, siblings: Lesson[]): Map<string, Support> {
  const support = new Map<string, Support>();
  if (lesson.mode === 'game' || lesson.mode === 'lux') return support;
  let idea: Idea | undefined;
  let calculated = false;
  for (const part of siblings) {
    if (part.group !== lesson.group || part.locale !== lesson.locale) continue;
    if (part.depth !== 1 && part.depth !== lesson.depth) continue;
    for (const step of part.steps) {
      if (step.kind === 'explain') idea = step;
      if (part.id !== lesson.id || step.kind !== 'problem') continue;
      const numeric = step.widget === 'numeric' && !!step.variants;
      support.set(step.id, { idea, opening: step === part.steps[0], firstCalculation: numeric && !calculated });
      calculated ||= numeric;
    }
    if (part.id === lesson.id) break;
  }
  return support;
}

/** Reuse the author's variant constraints and worked solution, never the assigned numbers and result together. */
export function workedExamples(problem: ResolvedProblem): ResolvedProblem[] {
  const examples: ResolvedProblem[] = [];
  if (problem.widget.kind !== 'numeric' || !problem.step.variants || !problem.answer || !problem.explanation) return examples;
  try {
    const target = resolveNumber(problem.answer.value);
    for (let seed = 1; seed <= 12 && examples.length < 3; seed++) {
      const other = resolveProblem(problem.step, seed, problem.locale);
      if (!other.explanation || other.explanation === problem.explanation) continue;
      if (other.prompt === problem.prompt && other.body === problem.body) continue;
      const value = resolveNumber(other.answer.value);
      if (!Number.isFinite(value) || Math.abs(target - value) <= Math.max(problem.answer.tolerance, 1e-9 * Math.max(1, Math.abs(target)))) continue;
      if (!examples.some((e) => e.prompt === other.prompt && e.body === other.body)) examples.push(other);
    }
  } catch {
    // A missing or malformed variant must never block the actual exercise.
  }
  return examples;
}


/** Distractors come only from explanations the learner has already reached. */
export function learnedChecks(lesson: Lesson, siblings: Lesson[], completed: ReadonlySet<string>) {
  const checks = new Map<string, RecallCheck>();
  if (lesson.mode === 'game' || lesson.mode === 'lux') return checks;
  const prior = siblings.filter((part) => part.id !== lesson.id && completed.has(part.id) && part.locale === lesson.locale);
  const known = new Set(recallPool(prior.flatMap((part) => part.steps.filter((step): step is Idea => step.kind === 'explain'))));
  for (const step of lesson.steps) {
    if (step.kind !== 'explain') continue;
    const check = recallCheck(step, [...known]);
    if (check) checks.set(step.id, check);
    for (const term of recallPool([step])) known.add(term);
  }
  return checks;
}
