/**
 * Lumen server for the end-to-end tests: the real API (accounts, sync, community, Lux rules,
 * moderation) on in-memory SQLite. Login mails are kept in memory instead of being sent, and
 * two test-only routes expose them: GET /__e2e/code?email=… returns the latest code.
 * "Sign in with Google" checks tokens against a test key instead of Google's:
 * GET /__e2e/google-token?sub=…&nonce=…&aud=… signs one (the tests stand in for Google's page).
 */
import { createSign, generateKeyPairSync } from 'node:crypto';
import { buildServer } from '../apps/server/src/app.ts';
import { authStore } from '../apps/server/src/auth.ts';
import { tutorReportStore } from '../apps/server/src/reports.ts';
import { socialStore } from '../apps/server/src/social/store.ts';
import { sqliteStore } from '../apps/server/src/store.ts';
import type { Mail } from '../apps/server/src/mail.ts';
import { fakeGuide } from './fakeGuide.ts';

const port = Number(process.env.E2E_API_PORT ?? 8790);
// E2E_TUTOR=fake: a stand-in language model that answers like Lux (for the store screenshots)
const fakeTutor = process.env.E2E_TUTOR === 'fake';
const fakeModel = (async (_url: string | URL | Request, init?: RequestInit) => {
  const body = String(init?.body ?? '');
  const guided = fakeGuide((JSON.parse(body) as { messages: { role: string; content: string }[] }).messages);
  if (guided) return new Response(JSON.stringify({ choices: [{ message: { content: guided } }] }), { status: 200 });
  const de = /Roboter|Aufgabe|Feld|Flagge|ä|ö|ü/.test(body);
  const content = de
    ? 'Zähl erst mal die Felder bis zur Flagge. Wie oft muss der Roboter dafür »vorwärts« fahren – und wann muss er sich drehen?'
    : 'First count the squares to the flag. How many times does the robot have to move forward – and when does it need to turn?';
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}) as typeof fetch;
// E2E_VOICE=fake: a stand-in speech service. It "speaks" a soft tone that lasts as long as the
// text would take to say, so the app's voice path (fetch, decode, play, lip sync) can be tried
// without a provider.
const fakeVoice = process.env.E2E_VOICE === 'fake';
function toneWav(seconds: number): Buffer {
  const rate = 22050;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // syllables: a hum that opens and closes about four times a second
    const syllable = Math.max(0, Math.sin(2 * Math.PI * 4 * t)) ** 2;
    const edge = Math.min(1, t * 20, (seconds - t) * 20);
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * (190 + 30 * Math.sin(t * 3)) * t) * syllable * edge * 0.25 * 32767), 44 + i * 2);
  }
  return buf;
}
const codes = new Map<string, string>();

export const GOOGLE_CLIENT = 'e2e-web.apps.googleusercontent.com';
const googleKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
const googleJwk = { ...(googleKey.publicKey.export({ format: 'jwk' }) as object), kid: 'e2e-google', alg: 'RS256', use: 'sig' };
const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
  if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return new Response(JSON.stringify({ keys: [googleJwk] }), { status: 200 });
  if (fakeVoice && String(url).startsWith('https://voice.e2e.test/')) {
    const text = String((JSON.parse(String(init?.body ?? '{}')) as { input?: string }).input ?? '');
    return new Response(new Uint8Array(toneWav(Math.min(6, 0.4 + text.length * 0.055))), { status: 200 });
  }
  return fakeTutor ? fakeModel(url as string, init) : fetch(url, init);
}) as typeof fetch;

const app = buildServer({
  store: sqliteStore(':memory:'),
  social: socialStore(':memory:'),
  auth: authStore(':memory:'),
  reports: tutorReportStore(':memory:'),
  adminToken: 'e2e-admin-token-0123456789',
  rateLimit: 100_000,
  tutorRateLimit: 100_000,
  signInLimits: { mailPerHour: 10_000, verifyPer10Min: 10_000, applePer10Min: 10_000, googlePer10Min: 10_000 },
  google: { webClientId: GOOGLE_CLIENT },
  tutor: fakeTutor ? { url: 'https://model.e2e.test/v1', model: 'lux-demo', provider: 'Demo', maxTokens: 300, temperature: 0.3, timeoutMs: 5000 } : null,
  voice: fakeVoice ? { provider: 'openai', label: 'Demo', url: 'https://voice.e2e.test/v1', model: 'demo', voice: { de: 'demo', en: 'demo' }, cacheDir: null, dailyChars: 1_000_000, timeoutMs: 5000 } : null,
  voiceRateLimit: 100_000,
  fetchImpl,
  email: {
    pepper: 'e2e-pepper-0123456789',
    send: async (m: Mail) => {
      const code = /\b(\d{6})\b/.exec(m.text)?.[1];
      if (code) codes.set(m.to.toLowerCase(), code);
    },
  },
});

app.get('/__e2e/code', async (req, reply) => {
  const email = String((req.query as { email?: string }).email ?? '').toLowerCase();
  const code = codes.get(email);
  return code ? { code } : reply.code(404).send({ error: 'no_code' });
});

app.get('/__e2e/google-token', async (req) => {
  const q = req.query as { sub?: string; nonce?: string; aud?: string };
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', kid: 'e2e-google' })}.${b64({ iss: 'https://accounts.google.com', aud: q.aud ?? GOOGLE_CLIENT, sub: q.sub, nonce: q.nonce, iat: now, exp: now + 600 })}`;
  return { idToken: `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(googleKey.privateKey).toString('base64url')}` };
});

app.listen({ port, host: '127.0.0.1' }).then(() => console.log(`e2e api on http://127.0.0.1:${port}`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => app.close().then(() => process.exit(0)));
