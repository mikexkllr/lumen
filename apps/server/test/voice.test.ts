import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../src/app.ts';
import { sqliteStore } from '../src/store.ts';
import { parseVoiceRequest, voiceConfigFromEnv, voiceKey, type VoiceConfig } from '../src/voice.ts';

const MP3 = Buffer.alloc(256, 7);
const cfg = (over: Partial<VoiceConfig> = {}): VoiceConfig => ({ provider: 'elevenlabs', label: 'ElevenLabs', url: 'https://tts.test/v1', apiKey: 'k', model: 'eleven_multilingual_v2', voice: { de: 'voice-de', en: 'voice-en' }, cacheDir: null, dailyChars: 1000, timeoutMs: 1000, ...over });

function fakeTts(seen: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [], status = 200): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(status === 200 ? MP3 : 'nope', { status });
  }) as typeof fetch;
}

const app = (voice: VoiceConfig | null, fetchImpl: typeof fetch, voiceRateLimit = 100) => buildServer({ store: sqliteStore(':memory:'), rateLimit: 1000, voice, voiceRateLimit, fetchImpl });
const say = (a: ReturnType<typeof app>, text: string, locale = 'de') => a.inject({ method: 'POST', url: '/v1/voice', payload: { text, locale } });

describe('voice endpoint', () => {
  it('is off without a provider and says so', async () => {
    const a = app(null, fakeTts());
    expect((await a.inject({ method: 'GET', url: '/v1/voice' })).json()).toEqual({ enabled: false, provider: null });
    expect((await a.inject({ method: 'GET', url: '/v1/features' })).json()).toMatchObject({ voice: false });
    expect((await say(a, 'Hallo')).statusCode).toBe(404);
  });

  it('asks ElevenLabs with the voice of the language and returns the audio', async () => {
    const seen: Parameters<typeof fakeTts>[0] = [];
    const a = app(cfg(), fakeTts(seen));
    expect((await a.inject({ method: 'GET', url: '/v1/voice' })).json()).toEqual({ enabled: true, provider: 'ElevenLabs' });
    const res = await say(a, '  Auf jedem Preisschild zählt,\n wo eine Ziffer steht. ');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.rawPayload.equals(MP3)).toBe(true);
    expect(seen[0].url).toBe('https://tts.test/v1/text-to-speech/voice-de?output_format=mp3_44100_128');
    expect(seen[0].headers['xi-api-key']).toBe('k');
    expect(seen[0].body).toEqual({ text: 'Auf jedem Preisschild zählt, wo eine Ziffer steht.', model_id: 'eleven_multilingual_v2' });
    await say(a, 'Hello', 'en-US');
    expect(seen[1].url).toContain('/text-to-speech/voice-en?');
  });

  it('speaks through an OpenAI-compatible server', async () => {
    const seen: Parameters<typeof fakeTts>[0] = [];
    const a = app(cfg({ provider: 'openai', label: 'OpenAI', model: 'gpt-4o-mini-tts', voice: { de: 'coral', en: 'coral' }, instructions: 'Warm und freundlich.', speed: 1.05 }), fakeTts(seen));
    expect((await say(a, 'Hallo')).statusCode).toBe(200);
    expect(seen[0].url).toBe('https://tts.test/v1/audio/speech');
    expect(seen[0].headers.Authorization).toBe('Bearer k');
    expect(seen[0].body).toEqual({ model: 'gpt-4o-mini-tts', input: 'Hallo', voice: 'coral', response_format: 'mp3', instructions: 'Warm und freundlich.', speed: 1.05 });
  });

  it('keeps a clip on disk and pays for it once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lumen-voice-'));
    const seen: Parameters<typeof fakeTts>[0] = [];
    const a = app(cfg({ cacheDir: dir }), fakeTts(seen));
    await say(a, 'Los geht’s!');
    await say(a, 'Los geht’s!');
    expect(seen).toHaveLength(1);
    expect(readdirSync(dir)).toEqual([`${voiceKey(cfg({ cacheDir: dir }), { text: 'Los geht’s!', locale: 'de' })}.mp3`]);
    // another server on the same data (a restart) finds the clip
    const b = app(cfg({ cacheDir: dir }), fakeTts(seen));
    expect((await say(b, 'Los geht’s!')).rawPayload.equals(MP3)).toBe(true);
    expect(seen).toHaveLength(1);
  });

  it('stops at the daily budget and at the rate limit, and refuses what is not plain text', async () => {
    const a = app(cfg({ dailyChars: 12 }), fakeTts());
    expect((await say(a, 'Zehn Zeich')).statusCode).toBe(200);
    const over = await say(a, 'Noch mehr');
    expect(over.statusCode).toBe(429);
    expect(over.json()).toEqual({ error: 'voice_budget' });
    const limited = app(cfg(), fakeTts(), 2);
    await say(limited, 'eins');
    await say(limited, 'zwei');
    expect((await say(limited, 'drei')).json()).toEqual({ error: 'rate_limited' });
    for (const payload of [{}, { text: '', locale: 'de' }, { text: 'x'.repeat(1201), locale: 'de' }, { text: 'Hola', locale: 'es' }, { text: 5, locale: 'de' }]) {
      expect((await app(cfg(), fakeTts()).inject({ method: 'POST', url: '/v1/voice', payload })).statusCode).toBe(400);
    }
  });

  it('does not charge the budget for a clip the provider failed to make', async () => {
    const a = app(cfg({ dailyChars: 10 }), fakeTts([], 500));
    expect((await say(a, 'Zehn Zeich')).statusCode).toBe(502);
    expect((await say(a, 'Zehn Zeich')).statusCode).toBe(502);
  });
});

describe('voice config', () => {
  it('needs a provider, a voice and (for ElevenLabs) a key', () => {
    expect(voiceConfigFromEnv({})).toBeNull();
    expect(voiceConfigFromEnv({ LUMEN_VOICE_PROVIDER: 'elevenlabs', LUMEN_VOICE_API_KEY: 'k' })).toBeNull();
    expect(voiceConfigFromEnv({ LUMEN_VOICE_PROVIDER: 'elevenlabs', LUMEN_VOICE_ID: 'v' })).toBeNull();
    expect(voiceConfigFromEnv({ LUMEN_VOICE_PROVIDER: 'elevenlabs', LUMEN_VOICE_API_KEY: 'k', LUMEN_VOICE_ID: 'v', LUMEN_VOICE_ID_EN: 'w' }, '/data')).toMatchObject({ label: 'ElevenLabs', url: 'https://api.elevenlabs.io/v1', model: 'eleven_multilingual_v2', voice: { de: 'v', en: 'w' }, cacheDir: '/data/voice', dailyChars: 150_000 });
    expect(voiceConfigFromEnv({ LUMEN_VOICE_PROVIDER: 'openai', LUMEN_VOICE_URL: 'http://kokoro:8880/v1/', LUMEN_VOICE_MODEL: 'kokoro', LUMEN_VOICE_ID: 'af_heart' })).toMatchObject({ label: 'kokoro', url: 'http://kokoro:8880/v1', voice: { de: 'af_heart', en: 'af_heart' } });
  });

  it('names a clip by text, language and voice', () => {
    const k = (c: VoiceConfig, text: string, locale: 'de' | 'en' = 'de') => voiceKey(c, { text, locale });
    expect(k(cfg(), 'Hallo')).toBe(k(cfg(), 'Hallo'));
    expect(k(cfg(), 'Hallo')).not.toBe(k(cfg(), 'Hallo!'));
    expect(k(cfg(), 'Hallo')).not.toBe(k(cfg(), 'Hallo', 'en'));
    expect(k(cfg(), 'Hallo')).not.toBe(k(cfg({ model: 'eleven_v4' }), 'Hallo'));
    expect(parseVoiceRequest({ text: 'a\n b', locale: 'de-DE' })).toEqual({ text: 'a b', locale: 'de' });
  });
});
