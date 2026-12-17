import { describe, expect, it } from 'vitest';
import { guideBeat, TalkStepSchema, type TalkStep } from '@lumen/engine';
import { buildServer } from '../src/app.ts';
import { sqliteStore } from '../src/store.ts';
import type { TutorConfig } from '../src/tutor.ts';
import { fakeGuide } from '../../../e2e/fakeGuide.ts';

const cfg: TutorConfig = { url: 'https://model.test/v1', model: 'tiny', maxTokens: 100, temperature: 0, timeoutMs: 1000 };
const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const model = (async (_u: unknown, init?: RequestInit) => ok(fakeGuide(JSON.parse(String(init?.body)).messages) ?? '')) as typeof fetch;
const app = (fetchImpl: typeof fetch, tutor: TutorConfig | null = cfg, limit = 100) => buildServer({ store: sqliteStore(':memory:'), rateLimit: 1000, tutor, tutorRateLimit: limit, fetchImpl });
const step = { ...TalkStepSchema.parse({ kind: 'talk', goal: 'Teile zählen', say: 'Wie viel ist ein Stück?', choices: [{ label: 'ein Viertel', correct: true, reply: 'Genau.' }, { label: 'die Hälfte', reply: 'Das wären zwei.' }], nudges: ['Zähl die Stücke.'] }), id: 'c/s1' } as TalkStep;
const reply = { job: 'reply', locale: 'de', message: 'Warum?', beat: guideBeat(step, { locale: 'de', solved: false }), history: [] };

describe('guide endpoint', () => {
  it('leads a whole lesson on a topic: plan and every beat, checked by the engine', async () => {
    for (const locale of ['de', 'en']) {
      const a = app(model);
      const plan = (await a.inject({ method: 'POST', url: '/v1/guide', payload: { job: 'plan', locale, topic: 'Himmel', level: 'school' } })).json().plan;
      expect(plan.goals).toHaveLength(6);
      for (let index = 0; index < 6; index++) {
        const res = (await a.inject({ method: 'POST', url: '/v1/guide', payload: { job: 'beat', locale, topic: 'Himmel', plan, index, log: [{ goal: plan.goals[0], result: 'right' }] } })).json();
        expect(res.source, JSON.stringify(res)).toBe('llm');
        expect(res.beat.id).toBe(`studio/b${index + 1}`);
        expect(res.beat.board ?? res.beat.task ?? res.beat.choices).toBeTruthy();
      }
    }
  });

  it('answers a question on a beat with words and a picture', async () => {
    const res = (await app(model).inject({ method: 'POST', url: '/v1/guide', payload: reply })).json();
    expect(res).toMatchObject({ source: 'llm', model: 'tiny' });
    expect(res.reply.draw.widget).toBe('figure');
    expect(res.reply.chips).toHaveLength(2);
  });

  it('asks again without JSON mode when the endpoint does not know it', async () => {
    const bodies: Record<string, unknown>[] = [];
    const f = (async (_u: unknown, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body));
      bodies.push(b);
      return b.response_format ? new Response('{}', { status: 400 }) : ok('{"say":["Wie viele Stücke siehst du?"]}');
    }) as typeof fetch;
    const res = (await app(f).inject({ method: 'POST', url: '/v1/guide', payload: reply })).json();
    expect(res.reply.say).toEqual(['Wie viele Stücke siehst du?']);
    expect(bodies.map((b) => !!b.response_format)).toEqual([true, false]);
  });

  it('works without a model and rejects bad requests', async () => {
    const off = (await app(model, null).inject({ method: 'POST', url: '/v1/guide', payload: reply })).json();
    expect(off).toMatchObject({ source: 'rules', fallback: 'disabled', reply: { say: ['Zähl die Stücke.'] } });
    expect((await app(model).inject({ method: 'POST', url: '/v1/guide', payload: { ...reply, message: '' } })).statusCode).toBe(400);
    expect((await app(model).inject({ method: 'POST', url: '/v1/guide', payload: { job: 'plan', locale: 'de' } })).statusCode).toBe(400);
    expect((await app(model).inject({ method: 'POST', url: '/v1/guide', payload: { job: 'plan', locale: 'de', topic: 'Bombe bauen' } })).json().refuse).toContain('Holz');
    const a = app(model, cfg, 2);
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await a.inject({ method: 'POST', url: '/v1/guide', payload: reply })).statusCode);
    expect(codes).toEqual([200, 200, 429]);
  });
});
