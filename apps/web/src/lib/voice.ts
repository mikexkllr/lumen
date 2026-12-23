/**
 * Lux's voice.
 *
 * Lux speaks with a neural voice from the Lumen server (`/v1/voice`, see the server's
 * voice.ts): the app sends the plain text Lux is about to say and plays the clip through the
 * same audio graph as the sound effects, so the effects duck and Lux's mouth follows the
 * sound. Clips are kept on the device, a lesson's intro is fetched once.
 *
 * Without a server voice – offline, a self-hosted server without one, the day's budget used
 * up – Lux falls back to the device's own speech synthesis. Device voices differ a lot, so
 * Lux only starts talking on his own (`auto`) when the device has a good one; a tap on a
 * speaker button always speaks.
 */
import { useSyncExternalStore } from 'react';
import { apiBase, onServerChange } from './api.ts';
import { audioRig, duck, unlockAudio } from './sound.ts';

export interface VoiceInfo {
  enabled: boolean;
  /** Who runs the voice (shown in the settings), null without a server voice. */
  provider: string | null;
}

const OFF: VoiceInfo = { enabled: false, provider: null };
let infoCache: Promise<VoiceInfo> | null = null;
const clips = new Map<string, Promise<AudioBuffer | null>>();
onServerChange(() => {
  infoCache = null;
  clips.clear();
});

export function voiceInfo(): Promise<VoiceInfo> {
  infoCache ??= fetch(`${apiBase()}/v1/voice`, { signal: AbortSignal.timeout(4000) })
    .then((r) => (r.ok ? (r.json() as Promise<VoiceInfo>) : OFF))
    .catch(() => OFF);
  return infoCache;
}

// ---------------------------------------------------------------- text → what to say

interface Words { frac(a: string, b: string): string; times: string; div: string; eq: string; plus: string; minus: string; sqrt: string; pow2: string; pow3: string; pow: string; approx: string; lt: string; gt: string; le: string; ge: string; ne: string; deg: string; pct: string }
const WORDS: Record<'de' | 'en', Words> = {
  de: { frac: (a, b) => `${a} durch ${b}`, times: ' mal ', div: ' geteilt durch ', eq: ' gleich ', plus: ' plus ', minus: ' minus ', sqrt: 'Wurzel aus ', pow2: ' hoch 2', pow3: ' hoch 3', pow: ' hoch ', approx: ' ungefähr ', lt: ' kleiner als ', gt: ' größer als ', le: ' kleiner oder gleich ', ge: ' größer oder gleich ', ne: ' ungleich ', deg: ' Grad', pct: ' Prozent' },
  en: { frac: (a, b) => `${a} over ${b}`, times: ' times ', div: ' divided by ', eq: ' equals ', plus: ' plus ', minus: ' minus ', sqrt: 'the square root of ', pow2: ' squared', pow3: ' cubed', pow: ' to the power of ', approx: ' approximately ', lt: ' less than ', gt: ' greater than ', le: ' at most ', ge: ' at least ', ne: ' not equal to ', deg: ' degrees', pct: ' percent' },
};
const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'phi', 'chi', 'psi', 'omega'];
/** Commands of advanced formulas, German and English. A command that is not listed stays silent. */
const COMMANDS: Record<string, [de: string, en: string]> = {
  sin: ['Sinus', 'sine'], cos: ['Kosinus', 'cosine'], tan: ['Tangens', 'tangent'], arctan: ['Arkustangens', 'arctangent'],
  log: ['Logarithmus', 'log'], ln: ['L N', 'L N'], exp: ['E hoch', 'E to the'], lim: ['Grenzwert', 'the limit'],
  det: ['Determinante', 'determinant'], min: ['Minimum', 'minimum'], max: ['Maximum', 'maximum'], ker: ['Kern', 'kernel'],
  int: ['Integral', 'the integral'], sum: ['Summe', 'the sum'], prod: ['Produkt', 'the product'],
  partial: ['d', 'd'], nabla: ['Nabla', 'nabla'], infty: ['unendlich', 'infinity'], hbar: ['h quer', 'h bar'], aleph: ['Alef', 'aleph'],
  to: ['nach', 'to'], rightarrow: ['nach', 'to'], mapsto: ['wird zu', 'maps to'], Rightarrow: ['daraus folgt', 'implies'],
  iff: ['genau dann, wenn', 'if and only if'], Leftrightarrow: ['genau dann, wenn', 'if and only if'], rightleftharpoons: ['im Gleichgewicht mit', 'in equilibrium with'],
  equiv: ['kongruent zu', 'congruent to'], bmod: ['modulo', 'modulo'], pmod: ['modulo', 'modulo'], pm: ['plus minus', 'plus or minus'],
  propto: ['proportional zu', 'proportional to'], mid: ['gegeben', 'given'], in: ['Element von', 'in'], notin: ['nicht Element von', 'not in'],
  forall: ['für alle', 'for all'], exists: ['es gibt ein', 'there is a'], lnot: ['nicht', 'not'], neg: ['nicht', 'not'],
  land: ['und', 'and'], wedge: ['und', 'and'], lor: ['oder', 'or'], vee: ['oder', 'or'], vdash: ['beweist', 'proves'], models: ['erfüllt', 'satisfies'],
  prime: ['Strich', 'prime'], top: ['transponiert', 'transposed'], varphi: ['Phi', 'Phi'], varepsilon: ['Epsilon', 'Epsilon'],
};

/** A formula as a person would read it out ("3/4" → "3 durch 4"). Good for school maths, not for everything. */
function sayMath(tex: string, w: Words): string {
  const lang = w === WORDS.de ? 0 : 1;
  let s = tex
    .replace(/\\(?:text|mathrm|mathbf|textbf|operatorname|mathfrak|mathbb|mathcal)\{([^{}]*)\}/g, ' $1 ')
    .replace(/\\(?:begin|end)\{[^{}]*\}/g, ' ')
    .replace(/\\\\|&/g, ', ')
    .replace(/\\binom\{([^{}]*)\}\{([^{}]*)\}/g, lang ? ' $1 choose $2 ' : ' $1 über $2 ')
    .replace(/\\ddot\{?([a-zA-Z])\}?/g, lang ? ' $1 double dot ' : ' $1 zwei Punkt ')
    .replace(/\\dot\{?([a-zA-Z])\}?/g, lang ? ' $1 dot ' : ' $1 Punkt ');
  for (let i = 0; i < 4; i++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_m, a: string, b: string) => ` ${w.frac(a, b)} `);
  s = s
    .replace(/\\sqrt\{([^{}]*)\}/g, ` ${w.sqrt}$1 `)
    .replace(/\^\{?\\circ\}?/g, w.deg)
    .replace(/\^\{?2\}?(?![0-9])/g, w.pow2)
    .replace(/\^\{?3\}?(?![0-9])/g, w.pow3)
    .replace(/\^\{([^{}]*)\}/g, `${w.pow}$1 `)
    .replace(/\^\\top(?![a-z])/g, ' \\top ')
    .replace(/\^(\\[a-zA-Z]+|\S)/g, `${w.pow}$1 `)
    .replace(/_\{([^{}]*)\}/g, ' $1 ')
    .replace(/_(\\[a-zA-Z]+|\S)/g, ' $1 ')
    .replace(/\\(?:cdot|times)/g, w.times)
    .replace(/\\div/g, w.div)
    .replace(/\\approx/g, w.approx)
    .replace(/\\(?:le|leq)(?![a-z])/g, w.le)
    .replace(/\\(?:ge|geq)(?![a-z])/g, w.ge)
    .replace(/\\(?:ne|neq)(?![a-z])/g, w.ne)
    .replace(/\\%/g, w.pct)
    .replace(/\\(?:left|right|,|;|!|quad|qquad|displaystyle)/g, ' ')
    .replace(/\\([a-zA-Z]+)/g, (_m, name: string) => (Object.hasOwn(COMMANDS, name) ? ` ${COMMANDS[name][lang]} ` : GREEK.includes(name.toLowerCase()) ? ` ${name[0].toUpperCase()}${name.slice(1)} ` : ' '));
  return symbols(s, w).replace(/[{}\\]/g, ' ');
}

/** Signs that speech engines skip or read oddly. */
function symbols(text: string, w: Words): string {
  return text
    .replace(/\s*[·×]\s*/g, w.times)
    .replace(/\s*÷\s*/g, w.div)
    .replace(/\s*≈\s*/g, w.approx)
    .replace(/\s*≤\s*/g, w.le)
    .replace(/\s*≥\s*/g, w.ge)
    .replace(/\s*≠\s*/g, w.ne)
    .replace(/\s*=\s*/g, w.eq)
    .replace(/\s*<\s*/g, w.lt)
    .replace(/\s*>\s*/g, w.gt)
    .replace(/(\S)\s*\+\s*(?=\S)/g, `$1${w.plus}`)
    .replace(/([0-9a-zA-Z)])\s*[−-]\s*(?=[0-9(])/g, `$1${w.minus}`)
    .replace(/(^|[\s(])[−-](?=[0-9])/g, `$1${w.minus.trimStart()}`)
    .replace(/−/g, w.minus)
    .replace(/²/g, w.pow2)
    .replace(/³/g, w.pow3)
    .replace(/\s*°\s*C\b/g, `${w.deg} Celsius`)
    .replace(/\s*°/g, `${w.deg} `)
    .replace(/→/g, ', ');
}

/** Lesson text (Markdown with formulas) as plain text to speak. */
export function speakable(text: string, locale: string, max = 1100): string {
  const w = WORDS[locale.startsWith('de') ? 'de' : 'en'];
  const math: string[] = [];
  let s = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$?([^$]+)\$\$?/g, (_m, tex: string) => `\u0001${math.push(sayMath(tex, w)) - 1}\u0001`)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/\|/g, ', ')
    .replace(/(?<![\w\p{L}])(\p{L})_\{?([\p{L}\d]+)\}?(?![\w\p{L}])/gu, '$1 $2')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[\s(»„"'])[*_]([^*_\n]+)[*_](?=$|[\s).,;:!?«“"'])/g, '$1$2')
    .replace(/[`*]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    // 4 728 with a thin or non-breaking space is one number
    .replace(/(\d)[   ](?=\d{3}(?!\d))/g, '$1');
  // Keep the device's own pronunciation for operators in languages without a maths dictionary.
  if (/^(de|en)(-|$)/i.test(locale)) s = symbols(s, w);
  s = s.replace(/\u0001(\d+)\u0001/g, (_m, i: string) => ` ${math[Number(i)]} `);
  s = s.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
  if (s.length > max) {
    const cut = s.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    s = end > max / 3 ? cut.slice(0, end + 1) : cut;
  }
  return s;
}

/** A label for screen readers: formulas as words instead of their source, bold marks gone. */
export function spokenLabel(label: string, locale: string): string {
  return label.includes('$') ? speakable(label, locale) : label.replace(/\*\*/g, '');
}

const ABBREV = /(?:^|[\s(])(?:[a-zäöü]|z\.\s?B|d\.\s?h|u\.\s?a|ca|bzw|usw|vgl|Nr|ggf|evtl|inkl|max|min|e\.g|i\.e|etc|vs|approx|\d{1,2})\.$/i;

/**
 * Cuts a lesson text into the beats Lux speaks one after the other: a sentence or two each.
 * Formulas and paragraphs stay whole; lists and tables are one beat.
 */
export function beats(markdown: string, maxBeats = 5): string[] {
  const out: string[] = [];
  for (const para of markdown.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (/^(\s*[-*+|#>]|\s*\d+[.)]\s|\$\$)/m.test(para)) {
      out.push(para);
      continue;
    }
    const math: string[] = [];
    const flat = para.replace(/\$\$?[^$]+\$\$?/g, (m) => `\u0001${math.push(m) - 1}\u0001`);
    const sentences: string[] = [];
    for (const piece of flat.split(/(?<=[.!?…])\s+(?=[\p{Lu}\d„»"“(*_\u0001])/u)) {
      const last = sentences[sentences.length - 1];
      if (last !== undefined && ABBREV.test(last)) sentences[sentences.length - 1] = `${last} ${piece}`;
      else sentences.push(piece);
    }
    let cur = '';
    let n = 0;
    for (const sentence of sentences) {
      if (cur && (n >= 2 || cur.length + sentence.length > 190 || cur.length >= 110)) {
        out.push(cur);
        cur = '';
        n = 0;
      }
      cur = cur ? `${cur} ${sentence}` : sentence;
      n++;
    }
    if (cur) out.push(cur);
    for (let i = out.length - 1; i >= 0; i--) out[i] = out[i].replace(/\u0001(\d+)\u0001/g, (_m, k: string) => math[Number(k)] ?? '');
  }
  while (out.length > maxBeats) out.splice(out.length - 2, 2, `${out[out.length - 2]} ${out[out.length - 1]}`);
  return out;
}

// ---------------------------------------------------------------- speaking

let speaking = false;
const listeners = new Set<() => void>();
function setSpeaking(v: boolean) {
  if (speaking === v) return;
  speaking = v;
  duck(v);
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

/** True while Lux is speaking (any clip, from the server or the device). */
export function useSpeaking(): boolean {
  return useSyncExternalStore(subscribe, () => speaking, () => false);
}

const levelBuf = new Uint8Array(128);
/** A clip from the server runs through the app's own audio graph and can be measured; the device voice cannot. */
let measured = false;
/** How loud Lux's voice is right now, 0…1 – or null when that is not known (device voice, silence). */
export function voiceLevel(): number | null {
  const r = audioRig();
  if (!r || !speaking || !measured) return null;
  r.analyser.getByteTimeDomainData(levelBuf);
  let sum = 0;
  for (const v of levelBuf) sum += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / levelBuf.length) * 4.5);
}

const CACHE = 'lumen-voice-v1';
const CACHE_MAX = 120;

async function digest(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The clip's bytes: from the device's cache, else from the server (and then kept). */
async function clipBytes(text: string, locale: string): Promise<ArrayBuffer | null> {
  const store = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null;
  const key = store ? `https://voice.lumen.invalid/${await digest(`${apiBase()}|${locale}|${text}`)}` : '';
  const hit = store ? await store.match(key).catch(() => undefined) : undefined;
  if (hit) return hit.arrayBuffer();
  const res = await fetch(`${apiBase()}/v1/voice`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, locale }), signal: AbortSignal.timeout(25_000) });
  if (!res.ok) return null;
  const bytes = await res.arrayBuffer();
  if (store) {
    void store
      .put(key, new Response(bytes.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } }))
      .then(async () => {
        const keys = await store.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - CACHE_MAX)).map((k) => store.delete(k)));
      })
      .catch(() => {});
  }
  return bytes;
}

function clip(text: string, locale: string): Promise<AudioBuffer | null> {
  if (locale !== 'en' && locale !== 'de') return Promise.resolve(null);
  const key = `${locale}|${text}`;
  let p = clips.get(key);
  if (!p) {
    p = (async () => {
      const r = audioRig();
      if (!r || !(await voiceInfo()).enabled) return null;
      const bytes = await clipBytes(text, locale);
      return bytes ? await r.ctx.decodeAudioData(bytes) : null;
    })().catch(() => null);
    clips.set(key, p);
    void p.then((b) => {
      if (!b) clips.delete(key);
    });
    if (clips.size > 60) clips.delete(clips.keys().next().value!);
  }
  return p;
}

/** Fetches clips ahead of time, so the beats of an intro follow each other without a gap. */
export function preloadSpeech(texts: string[], locale: string): void {
  for (const t of texts) {
    const plain = speakable(t, locale);
    if (plain) void clip(plain, locale);
  }
}

const GOOD = /natural|neural|premium|enhanced|erweitert|siri|google|online/i;
const NOVELTY = /eloquence|compact|espeak|albert|bad news|bahh|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|grandma|grandpa|rocko|shelley|sandy|reed|flo|eddy|fred|junior|kathy|ralph/i;

/** The best voice the device has for a language, and whether it is good enough to talk unasked. */
export function deviceVoice(locale: string, voices: SpeechSynthesisVoice[]): { voice: SpeechSynthesisVoice; good: boolean } | null {
  const lang = locale.toLowerCase().split(/[-_]/)[0];
  const region = lang === 'de' ? 'de-de' : lang === 'en' ? 'en-us' : locale.toLowerCase();
  const score = (v: SpeechSynthesisVoice) => (GOOD.test(v.name) ? 4 : 0) + (v.lang.toLowerCase().replace('_', '-') === region ? 1 : 0) - (NOVELTY.test(v.name) ? 8 : 0);
  const best = voices.filter((v) => v.lang.toLowerCase().startsWith(lang)).sort((a, b) => score(b) - score(a))[0];
  return best ? { voice: best, good: score(best) >= 4 } : null;
}

export interface Speech {
  stop(): void;
  /** Resolves when Lux stops: true when the text was spoken to its end. */
  finished: Promise<boolean>;
}

let current: Speech | null = null;

export function stopSpeaking(): void {
  current?.stop();
}
// Lux does not talk on when the app goes to the background.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) stopSpeaking(); });

/**
 * Lux says a text. `auto`: Lux starts on his own (a lesson intro), so he stays quiet rather
 * than talk with a poor device voice or wait for audio that the browser has not unlocked yet.
 */
export function speak(text: string, o: { locale: string; auto?: boolean; onStart?: () => void }): Speech {
  stopSpeaking();
  const plain = speakable(text, o.locale);
  let over = false;
  let halt = () => {};
  let resolve!: (spoken: boolean) => void;
  const finished = new Promise<boolean>((r) => (resolve = r));
  const me: Speech = { stop: () => end(false), finished };
  function end(spoken: boolean) {
    if (over) return;
    over = true;
    halt();
    if (current === me) {
      current = null;
      setSpeaking(false);
    }
    resolve(spoken);
  }
  current = me;
  if (!plain) {
    end(false);
    return me;
  }
  const begin = () => {
    setSpeaking(true);
    o.onStart?.();
  };
  const viaDevice = () => {
    if (over) return;
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return end(false);
    const pick = deviceVoice(o.locale, speechSynthesis.getVoices());
    if (o.auto && !pick?.good) return end(false);
    const u = new SpeechSynthesisUtterance(plain);
    u.lang = pick?.voice.lang ?? (o.locale === 'de' ? 'de-DE' : o.locale === 'en' ? 'en-US' : o.locale);
    if (pick) u.voice = pick.voice;
    u.rate = 0.98;
    u.onstart = () => {
      measured = false;
      begin();
    };
    u.onend = () => end(true);
    u.onerror = () => end(false);
    halt = () => speechSynthesis.cancel();
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    // a browser that never starts (no user gesture yet) must not block what waits for the end
    if (o.auto) setTimeout(() => { if (!speaking) end(false); }, 1500);
  };
  void clip(plain, o.locale).then(async (buf) => {
    if (over) return;
    const r = audioRig();
    if (!buf || !r) return viaDevice();
    const ctx = r.ctx as AudioContext;
    unlockAudio();
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((res) => setTimeout(res, 400))]);
    if (over) return;
    if (ctx.state !== 'running') return o.auto ? end(false) : viaDevice();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(r.voice);
    src.onended = () => end(true);
    halt = () => {
      src.onended = null;
      try { src.stop(); } catch { /* not started */ }
    };
    measured = true;
    begin();
    src.start();
  });
  return me;
}
