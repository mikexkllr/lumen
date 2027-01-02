/**
 * Lessons led by Lux (`mode: lux`). A `talk` step is one beat: Lux speaks, the board shows
 * something, and the learner does one thing – on the board, by tapping an answer or in their
 * own words. The authored beat is complete, so it works offline and for children, who never
 * talk to a language model. With a model (see guide.ts) Lux also answers whatever is written.
 */
import { evaluatePredicate } from './expr.ts';
import type { ProblemStep, Step, TalkStep } from './schema.ts';
import { teachHits, teachNeeded, type TeachParams } from './widgets/teach.ts';

export type TalkTurn = 'task' | 'choices' | 'ask' | 'none';

/** What the learner does in this beat. `opinion` choices (none is correct) count as `choices`. */
export const talkTurn = (s: TalkStep): TalkTurn => (s.task ? 'task' : s.choices ? 'choices' : s.ask ? 'ask' : 'none');

/** Steps where the learner does something that can be right: tasks, and beats with a turn. */
export const isTurn = (s: Step): boolean => s.kind === 'problem' || (s.kind === 'talk' && !!(s.task || s.ask || s.choices?.some((c) => c.correct)));

/** Text split at blank lines: one speech bubble each. */
export const talkBubbles = (text: string): string[] => text.split(/\n\s*\n/).map((b) => b.trim().replace(/\s*\n\s*/g, ' ')).filter(Boolean);

/** The open question of a beat as params of the `teach` widget. */
export const askParams = (s: TalkStep): TeachParams => ({ keywords: s.ask!.keywords, min: s.ask!.min, sample: s.ask!.sample, placeholder: s.ask!.placeholder });

/** Whether an answer in the learner's own words covers enough of the key ideas. */
export function askUnderstood(s: TalkStep, text: string): boolean {
  const p = askParams(s);
  return teachHits(text, p).filter(Boolean).length >= teachNeeded(p);
}

/** The first key ideas an answer leaves out – for a nudge that names them. */
export function askMissing(s: TalkStep, text: string): string[] {
  const p = askParams(s);
  return teachHits(text, p).flatMap((hit, i) => (hit ? [] : [p.keywords[i][0]]));
}

/**
 * A beat's turn as a problem step with the same id. Checking, the review of mistakes and the
 * evals treat it like any other task; `null` when there is nothing to get right.
 */
export function talkProblem(s: TalkStep): ProblemStep | null {
  if (!isTurn(s)) return null;
  const base = { kind: 'problem' as const, id: s.id, depth: s.depth, hints: s.nudges, feedback: [], difficulty: 1 as const };
  const bubbles = talkBubbles(s.say);
  const question = bubbles[bubbles.length - 1];
  const visual = s.board && !s.board.interactive ? s.board : undefined;
  if (s.task) return { ...base, ...s.task, hints: s.task.hints.length ? s.task.hints : s.nudges, visual, kind: 'problem', id: s.id, depth: s.depth };
  if (s.choices) {
    return {
      ...base,
      widget: 'choice',
      prompt: question,
      visual,
      params: { options: s.choices.map((c) => (c.correct ? { label: c.label, correct: true } : { label: c.label, feedback: c.reply })) },
      explanation: s.choices.find((c) => c.correct)?.reply,
    };
  }
  return { ...base, widget: 'teach', prompt: question, visual, params: { ...askParams(s) } };
}

/** Index of the next remark whose condition holds and that has not been said yet, or -1. */
export function watchIndex(s: Pick<TalkStep, 'watch'>, scope: Record<string, unknown>, said?: ReadonlySet<number>): number {
  return s.watch.findIndex((w, i) => {
    if (said?.has(i)) return false;
    try {
      return evaluatePredicate(w.when, scope);
    } catch {
      return false; // broken conditions are reported by the evals
    }
  });
}
