/**
 * Lux's voice (AGPL-3.0-or-later).
 *
 * Turns a short text into speech with a neural voice: ElevenLabs, or any server that speaks
 * OpenAI's `/audio/speech` (OpenAI itself, or a self-hosted open model behind that API). The
 * app sends only the text Lux is about to say – lesson text and Lux's lines, never an account
 * or a device id – and the provider sees the server's address, not the learner's.
 *
 * Lesson text is the same for everyone, so every clip is kept on disk under a hash of what
 * was asked for: a lesson's intro is paid for once. A daily budget of freshly synthesized
 * characters caps what a day can cost; beyond it (or without a provider) the app speaks with
 * the device's own voice.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type VoiceLocale = 'de' | 'en';

export interface VoiceConfig {
  provider: 'elevenlabs' | 'openai';
  /** Who speaks, shown in the app's settings and privacy notes (e.g. "ElevenLabs"). */
  label: string;
  /** API base, e.g. https://api.elevenlabs.io/v1 or https://api.openai.com/v1 */
  url: string;
  apiKey?: string;
  model: string;
  /** Voice per language: an ElevenLabs voice id, or a voice name for OpenAI-compatible servers. */
  voice: Record<VoiceLocale, string>;
  /** How to speak, for models that take a direction (OpenAI's gpt-4o-mini-tts). */
  instructions?: string;
  /** 1 = the voice's own pace. */
  speed?: number;
  /** Where clips are kept; null keeps nothing (tests). */
  cacheDir: string | null;
  /** Characters that may be synthesized per day (clips from the cache are free). */
  dailyChars: number;
  timeoutMs: number;
}

export const MAX_VOICE_CHARS = 1200;

export function voiceConfigFromEnv(env: NodeJS.ProcessEnv = process.env, dataDir = '.'): VoiceConfig | null {
  const provider = (env.LUMEN_VOICE_PROVIDER ?? '').toLowerCase();
  if (provider !== 'elevenlabs' && provider !== 'openai') return null;
  const eleven = provider === 'elevenlabs';
  const one = env.LUMEN_VOICE_ID || (eleven ? '' : 'coral');
  const voice = { de: env.LUMEN_VOICE_ID_DE || one, en: env.LUMEN_VOICE_ID_EN || one };
  if (!voice.de || !voice.en) {
    console.warn('LUMEN_VOICE_ID (or LUMEN_VOICE_ID_DE and LUMEN_VOICE_ID_EN) is missing – Lux speaks with the device voice.');
    return null;
  }
  if (eleven && !env.LUMEN_VOICE_API_KEY) {
    console.warn('LUMEN_VOICE_API_KEY is missing – Lux speaks with the device voice.');
    return null;
  }
  const url = (env.LUMEN_VOICE_URL || (eleven ? 'https://api.elevenlabs.io/v1' : 'https://api.openai.com/v1')).replace(/\/$/, '');
  const host = (() => { try { return new URL(url).hostname; } catch { return url; } })();
  const speed = Number(env.LUMEN_VOICE_SPEED);
  return {
    provider,
    label: env.LUMEN_VOICE_LABEL || (eleven ? 'ElevenLabs' : host === 'api.openai.com' ? 'OpenAI' : host),
    url,
    apiKey: env.LUMEN_VOICE_API_KEY || undefined,
    model: env.LUMEN_VOICE_MODEL || (eleven ? 'eleven_multilingual_v2' : 'gpt-4o-mini-tts'),
    voice,
    instructions: env.LUMEN_VOICE_INSTRUCTIONS || undefined,
    speed: Number.isFinite(speed) && speed >= 0.7 && speed <= 1.3 ? speed : undefined,
    cacheDir: env.LUMEN_VOICE_CACHE || join(dataDir, 'voice'),
    dailyChars: Math.max(0, Number(env.LUMEN_VOICE_DAILY_CHARS ?? 150_000) || 0),
    timeoutMs: Number(env.LUMEN_VOICE_TIMEOUT_MS || 20_000),
  };
}

export interface VoiceRequest {
  text: string;
  locale: VoiceLocale;
}

/** Validates an untrusted request body. Returns an error string or the typed request. */
export function parseVoiceRequest(body: unknown): VoiceRequest | string {
  if (!body || typeof body !== 'object') return 'body must be an object';
  const b = body as Record<string, unknown>;
  if (typeof b.text !== 'string') return 'missing text';
  // one line of plain text: the app strips markup and formulas before it asks
  const text = b.text.replace(/\s+/g, ' ').trim();
  if (!text) return 'empty text';
  if (text.length > MAX_VOICE_CHARS) return 'text too long';
  const locale = typeof b.locale === 'string' && b.locale.toLowerCase().startsWith('de') ? 'de' : typeof b.locale === 'string' && b.locale.toLowerCase().startsWith('en') ? 'en' : null;
  if (!locale) return 'invalid locale';
  return { text, locale };
}

/** Names a clip: the same text in the same voice is the same file. */
export function voiceKey(cfg: VoiceConfig, req: VoiceRequest): string {
  return createHash('sha256').update(JSON.stringify([cfg.provider, cfg.url, cfg.model, cfg.voice[req.locale], cfg.instructions ?? '', cfg.speed ?? 1, req.locale, req.text])).digest('hex');
}

async function synthesize(cfg: VoiceConfig, req: VoiceRequest, fetchImpl: typeof fetch): Promise<Buffer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  try {
    const voice = cfg.voice[req.locale];
    const res =
      cfg.provider === 'elevenlabs'
        ? await fetchImpl(`${cfg.url}/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', 'xi-api-key': cfg.apiKey ?? '', Accept: 'audio/mpeg' },
            body: JSON.stringify({
              text: req.text,
              model_id: cfg.model,
              // multilingual v2 reads the language from the text; the newer models can be told
              ...(/multilingual_v2/.test(cfg.model) ? {} : { language_code: req.locale }),
              ...(cfg.speed ? { voice_settings: { speed: cfg.speed } } : {}),
            }),
          })
        : await fetchImpl(`${cfg.url}/audio/speech`, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
            body: JSON.stringify({ model: cfg.model, input: req.text, voice, response_format: 'mp3', ...(cfg.instructions ? { instructions: cfg.instructions } : {}), ...(cfg.speed ? { speed: cfg.speed } : {}) }),
          });
    if (!res.ok) throw new Error(`voice upstream ${res.status}`);
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length < 64) throw new Error('voice upstream sent no audio');
    return audio;
  } finally {
    clearTimeout(timer);
  }
}

export type VoiceResult = { audio: Buffer; cached: boolean } | { error: 'budget' | 'unavailable'; detail?: string };

export interface VoiceService {
  speak(req: VoiceRequest): Promise<VoiceResult>;
  /** Characters synthesized today (not counting the cache). */
  usedToday(): number;
}

export function voiceService(cfg: VoiceConfig, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): VoiceService {
  if (cfg.cacheDir) mkdirSync(cfg.cacheDir, { recursive: true });
  const file = (key: string) => join(cfg.cacheDir!, `${key}.mp3`);
  const inFlight = new Map<string, Promise<VoiceResult>>();
  let day = '';
  let used = 0;
  const today = () => {
    const d = new Date(now()).toISOString().slice(0, 10);
    if (d !== day) {
      day = d;
      used = 0;
    }
    return used;
  };
  return {
    usedToday: today,
    speak(req) {
      const key = voiceKey(cfg, req);
      if (cfg.cacheDir) {
        try {
          return Promise.resolve({ audio: readFileSync(file(key)), cached: true });
        } catch {
          /* not spoken yet */
        }
      }
      // two learners opening the same lesson at once pay for one clip
      const running = inFlight.get(key);
      if (running) return running;
      if (today() + req.text.length > cfg.dailyChars) return Promise.resolve({ error: 'budget' });
      used += req.text.length;
      const job = synthesize(cfg, req, fetchImpl)
        .then((audio): VoiceResult => {
          if (cfg.cacheDir) {
            const tmp = `${file(key)}.${process.pid}.tmp`;
            writeFileSync(tmp, audio);
            renameSync(tmp, file(key));
          }
          return { audio, cached: false };
        })
        .catch((e: unknown): VoiceResult => {
          // nothing was spoken: the characters go back into today's budget
          used = Math.max(0, used - req.text.length);
          return { error: 'unavailable', detail: String((e as Error)?.message ?? e).slice(0, 120) };
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, job);
      return job;
    },
  };
}
