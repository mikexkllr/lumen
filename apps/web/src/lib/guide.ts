/**
 * Client side of Lux as a guide (see guide.ts in the engine): asks the server – or, with an own
 * key, the learner's provider directly – and falls back to the authored help of the lesson.
 */
import { ruleGuide, runGuide, type GuideAnswer, type GuideRequest } from '@lumen/engine';
import { useEffect, useState } from 'react';
import { apiBase } from './api.ts';
import { completeRaw, type ByokConfig } from './byok.ts';
import { isKid, type Settings } from './settings.ts';
import { useApp } from './store.tsx';
import { tutorStatus, type TutorStatusInfo } from './tutor.ts';

const rules = (req: GuideRequest, fallback: 'disabled' | 'unavailable'): GuideAnswer => ({ source: 'rules', reply: req.job === 'reply' ? ruleGuide(req) : undefined, fallback });

export async function askGuide(req: GuideRequest, o: { allowed: boolean; byok?: ByokConfig | null }): Promise<GuideAnswer> {
  if (!o.allowed) return rules(req, 'disabled');
  const timeoutMs = req.job === 'reply' ? 30_000 : 100_000;
  if (o.byok) return runGuide(req, (messages, c) => completeRaw(o.byok!, messages, { ...c, timeoutMs: 45_000, json: true }), o.byok.model);
  try {
    const res = await fetch(`${apiBase()}/v1/guide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? ((await res.json()) as GuideAnswer) : rules(req, 'unavailable');
  } catch {
    return rules(req, 'unavailable');
  }
}

/**
 * Whether Lux can think for himself here.
 *  - `off`: children, the tutor switched off, or no model to be had – the authored lesson does it all
 *  - `ask`: there is a model, but the learner has not allowed it yet
 *  - `on`
 */
export type GuideMode = 'loading' | 'off' | 'ask' | 'on';

export const guideAllowed = (s: Settings): boolean => s.tutor !== false && !isKid(s);

export function useGuideMode(): { mode: GuideMode; info: TutorStatusInfo | null } {
  const { settings, online } = useApp();
  const [info, setInfo] = useState<TutorStatusInfo | null | undefined>(undefined);
  const allowed = guideAllowed(settings);
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    void tutorStatus().then((i) => { if (live) setInfo(i); });
    return () => { live = false; };
  }, [allowed, online]);
  if (!allowed) return { mode: 'off', info: null };
  if (settings.tutorByok) return { mode: 'on', info: info ?? null };
  if (info === undefined) return { mode: 'loading', info: null };
  if (!info?.model) return { mode: 'off', info: null };
  return { mode: settings.tutorConsent === true ? 'on' : 'ask', info };
}
