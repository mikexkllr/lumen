/** Deals the mini-game that follows a lesson, from what the learner has finished so far. */
import { useEffect, useState } from 'react';
import { buildInterlude, interludeRecord, type Interlude } from '@lumen/engine';
import type { ContentLibrary } from './content.ts';
import { useApp } from './store.tsx';

export async function dealInterlude(lib: ContentLibrary, lessonId: string, completed: ReadonlySet<string>, round: number): Promise<Interlude | null> {
  const topicId = lib.catalog.concepts[lessonId]?.topicId;
  if (!topicId) return null;
  const { concepts } = await lib.topic(topicId);
  // a course can be translated in parts: one round stays in one language
  const locale = concepts.find((c) => c.id === lessonId)?.locale;
  const known = concepts.filter((c) => c.locale === locale && (c.id === lessonId || completed.has(c.id)));
  const own = buildInterlude(known, lessonId, round);
  if (own) return own;
  // the first lesson of a course may not hold enough yet: bring back the course before it
  const topics = lib.catalog.paths.find((p) => p.topics.includes(topicId))?.topics ?? [];
  const before = topics.slice(0, topics.indexOf(topicId)).reverse().find((id) => lib.catalog.topics.find((tp) => tp.id === id)?.units.some((u) => u.concepts.some((c) => completed.has(c))));
  if (!before) return null;
  const earlier = (await lib.topic(before)).concepts.filter((c) => c.locale === locale && completed.has(c.id));
  return buildInterlude([...earlier, ...known], lessonId, round);
}

/** The next mini-game after a lesson; undefined while it is being dealt, null when there is none. */
export function useInterlude(lessonId: string | null): { deck: Interlude | null | undefined; best: Record<string, number>; round: number } {
  const { lib, events, progress } = useApp();
  const topicId = lessonId ? lib?.catalog.concepts[lessonId]?.topicId : undefined;
  // fixed for the visit: finishing the game must not deal the next one under the learner's hands
  const [{ played, best }] = useState(() => interludeRecord(events, topicId ?? ''));
  const [deck, setDeck] = useState<Interlude | null | undefined>(undefined);
  useEffect(() => {
    if (!lib || !lessonId) return setDeck(null);
    let live = true;
    dealInterlude(lib, lessonId, progress.completedConcepts, played).then((d) => { if (live) setDeck(d); }, () => { if (live) setDeck(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, lessonId, played]);
  return { deck, best, round: played };
}
