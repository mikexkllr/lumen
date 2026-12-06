/**
 * Lumen's sounds as sample data (no audio files, no network, no Web Audio in here).
 *
 * Every sound is computed once into a short stereo clip; lib/sound.ts only plays the clips.
 * That keeps playback free of glitches on phones (one buffer instead of dozens of live
 * oscillators) and makes the sounds testable: a clip is plain numbers.
 *
 * One small band, one key (D major, so sounds that overlap never clash):
 *  - keys: a soft electric-piano tone – everything that answers the learner
 *  - wood: a short, round marimba note – touches and play
 *  - bubble: Lux's own little voice
 *  - a pad and a breath of air under the big moments
 * all of it in a small room. Nothing rings above the range where a phone speaker turns
 * harsh: the highest note is E6, and the brightness of a note fades within a few
 * hundredths of a second.
 */

export interface Clip {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

const TAU = Math.PI * 2;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A small deterministic noise source: a clip is the same every time it is built. */
function noiseSource(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** The tape a sound is recorded on: the direct signal and what is sent into the room. */
class Mix {
  readonly sr: number;
  readonly n: number;
  readonly dry: [Float32Array, Float32Array];
  readonly send: [Float32Array, Float32Array];
  readonly noise = noiseSource(20261206);
  constructor(sr: number, seconds: number) {
    this.sr = sr;
    this.n = Math.ceil(sr * seconds);
    this.dry = [new Float32Array(this.n), new Float32Array(this.n)];
    this.send = [new Float32Array(this.n), new Float32Array(this.n)];
  }
  /** First sample and number of samples of something that starts at `at` and lasts `seconds`. */
  span(at: number, seconds: number): [number, number] {
    const start = Math.max(0, Math.round(at * this.sr));
    return [start, Math.max(0, Math.min(this.n - start, Math.ceil(seconds * this.sr)))];
  }
}

/** Equal-power pan, −1 (left) … 1 (right); the middle is 1 on both sides. */
function panGains(pan = 0): [number, number] {
  const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(a) * Math.SQRT2, Math.sin(a) * Math.SQRT2];
}

/** A raised-cosine fade-in: no click, however short. */
const fadeIn = (t: number, len: number) => (t >= len ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * t) / len));

interface NoteOpts {
  gain?: number;
  /** How long the note rings, 1 = its natural length. */
  ring?: number;
  /** How bright the attack is, 1 = normal. */
  bright?: number;
  /** How much of it goes into the room. */
  send?: number;
  pan?: number;
}

/**
 * Keys: a soft electric piano. One sine modulates another of the same pitch; the depth of
 * that modulation falls off quickly, so the note starts with a little shine and settles into
 * a pure, warm tone. A quiet partial two octaves up is the mallet's "ting"; a puff of
 * low noise is its felt. Two decays (a quick one, a slow one) make it ring like a struck
 * thing instead of fading like a beep.
 */
function keys(m: Mix, midi: number, at: number, o: NoteOpts = {}) {
  const f = hz(midi);
  const gain = o.gain ?? 1;
  const bright = o.bright ?? 1;
  const send = o.send ?? 0.3;
  const k = (440 / f) ** 0.35; // high notes are shorter
  const tFast = 0.055 * k;
  const tSlow = 0.36 * k * (o.ring ?? 1);
  const [start, len] = m.span(at, tSlow * 7);
  const pan = panGains(o.pan);
  const w = (TAU * f) / m.sr;
  const dFast = Math.exp(-1 / (tFast * m.sr));
  const dSlow = Math.exp(-1 / (tSlow * m.sr));
  const dIndex = Math.exp(-1 / (0.075 * m.sr));
  const dTing = Math.exp(-1 / (0.035 * m.sr));
  let eFast = 0.5;
  let eSlow = 0.5;
  // the modulation falls from "a little shine" to "a warm tone with its octave in it"
  let index = bright * 0.85;
  const rest = 0.38 * Math.min(1, bright + 0.2);
  let ting = bright * 0.13;
  for (let i = 0; i < len; i++) {
    const ph = w * i;
    const body = Math.sin(ph + (index + rest) * Math.sin(ph));
    const v = (body + ting * Math.sin(4 * ph)) * (eFast + eSlow) * fadeIn(i / m.sr, 0.003) * gain;
    eFast *= dFast;
    eSlow *= dSlow;
    index *= dIndex;
    ting *= dTing;
    for (let ch = 0; ch < 2; ch++) {
      m.dry[ch][start + i] += v * pan[ch];
      m.send[ch][start + i] += v * pan[ch] * send;
    }
  }
  thump(m, at, { gain: gain * 0.1 * bright, cutoff: Math.min(2400, f * 3), pan: o.pan });
}

/**
 * Wood: a marimba bar. The fundamental, the bar's second mode tuned two octaves up and a
 * trace of the third; the upper two are gone in a blink, which is what makes it "tock"
 * instead of "ping".
 */
function wood(m: Mix, midi: number, at: number, o: NoteOpts = {}) {
  const f = hz(midi);
  const gain = o.gain ?? 1;
  const bright = o.bright ?? 1;
  const send = o.send ?? 0.12;
  const k = (330 / f) ** 0.4;
  const pan = panGains(o.pan);
  const partials: [number, number, number][] = [
    [1, 1, 0.07 * k * (o.ring ?? 1)],
    [4, 0.2 * bright, 0.02],
    [10, 0.04 * bright, 0.008],
  ];
  const [start, len] = m.span(at, partials[0][2] * 7);
  for (const [mult, amp, tau] of partials) {
    if (f * mult > m.sr * 0.45) continue;
    const w = (TAU * f * mult) / m.sr;
    const d = Math.exp(-1 / (tau * m.sr));
    let e = amp * gain;
    const n = Math.min(len, Math.ceil(tau * 7 * m.sr));
    for (let i = 0; i < n; i++) {
      const v = Math.sin(w * i) * e * fadeIn(i / m.sr, 0.002);
      e *= d;
      for (let ch = 0; ch < 2; ch++) {
        m.dry[ch][start + i] += v * pan[ch];
        m.send[ch][start + i] += v * pan[ch] * send;
      }
    }
  }
  thump(m, at, { gain: gain * 0.16 * bright, cutoff: Math.min(2200, f * 4), pan: o.pan });
}

/** A muted note: almost only the fundamental, damped at once. For "not yet". */
function mute(m: Mix, midi: number, at: number, o: NoteOpts = {}) {
  const f = hz(midi);
  const gain = o.gain ?? 1;
  const tau = 0.075 * (o.ring ?? 1);
  const [start, len] = m.span(at, tau * 7);
  const pan = panGains(o.pan);
  const w = (TAU * f) / m.sr;
  const d = Math.exp(-1 / (tau * m.sr));
  let e = gain;
  for (let i = 0; i < len; i++) {
    const ph = w * i;
    const v = (Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph)) * e * fadeIn(i / m.sr, 0.005);
    e *= d;
    for (let ch = 0; ch < 2; ch++) {
      m.dry[ch][start + i] += v * pan[ch];
      m.send[ch][start + i] += v * pan[ch] * (o.send ?? 0.04);
    }
  }
  thump(m, at, { gain: gain * 0.22, cutoff: 900, pan: o.pan });
}

/** The soft knock of a mallet or a fingertip: a few milliseconds of low-passed noise. */
function thump(m: Mix, at: number, o: { gain: number; cutoff: number; pan?: number }) {
  const [start, len] = m.span(at, 0.02);
  const pan = panGains(o.pan);
  const a = 1 - Math.exp((-TAU * o.cutoff) / m.sr);
  const d = Math.exp(-1 / (0.0028 * m.sr));
  let e = o.gain * 2.2;
  let l1 = 0;
  let l2 = 0;
  for (let i = 0; i < len; i++) {
    l1 += (m.noise() - l1) * a;
    l2 += (l1 - l2) * a;
    const v = l2 * e * fadeIn(i / m.sr, 0.0006);
    e *= d;
    m.dry[0][start + i] += v * pan[0];
    m.dry[1][start + i] += v * pan[1];
  }
}

/** A drop of water: a sine that slides up while it fades. Lux's voice when he is not speaking. */
function bubble(m: Mix, from: number, to: number, at: number, o: { gain?: number; len?: number; send?: number } = {}) {
  const dur = o.len ?? 0.08;
  const gain = o.gain ?? 1;
  const send = o.send ?? 0.15;
  const tau = dur * 0.5;
  const [start, len] = m.span(at, dur + tau * 5);
  const d = Math.exp(-1 / (tau * m.sr));
  let e = gain;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / m.sr;
    const f = t < dur ? from * (to / from) ** (t / dur) : to;
    ph += (TAU * f) / m.sr;
    const v = (Math.sin(ph) + 0.1 * Math.sin(2 * ph)) * e * fadeIn(t, 0.006);
    if (t > dur * 0.35) e *= d;
    for (let ch = 0; ch < 2; ch++) {
      m.dry[ch][start + i] += v;
      m.send[ch][start + i] += v * send;
    }
  }
}

/** A warm chord that swells and lets go: three slightly detuned sines per note. */
function pad(m: Mix, midis: number[], at: number, o: { gain?: number; attack?: number; hold?: number; release?: number; send?: number } = {}) {
  const attack = o.attack ?? 0.2;
  const hold = o.hold ?? 0.2;
  const release = o.release ?? 0.9;
  const send = o.send ?? 0.4;
  const [start, len] = m.span(at, attack + hold + release);
  for (const midi of midis) {
    const f = hz(midi);
    const gain = ((o.gain ?? 1) / midis.length) * Math.min(1, (330 / f) ** 0.5);
    const w = (TAU * f) / m.sr;
    const cents = 2 ** (5 / 1200);
    for (let i = 0; i < len; i++) {
      const t = i / m.sr;
      const env = t < attack ? fadeIn(t, attack) : t < attack + hold ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (t - attack - hold)) / release);
      const mid = Math.sin(w * i) + 0.07 * Math.sin(2 * w * i);
      const l = (mid + 0.3 * Math.sin(w * cents * i)) * env * gain;
      const r = (mid + 0.3 * Math.sin((w / cents) * i)) * env * gain;
      m.dry[0][start + i] += l;
      m.dry[1][start + i] += r;
      m.send[0][start + i] += l * send;
      m.send[1][start + i] += r * send;
    }
  }
}

/** Air: low-passed noise whose colour moves – a breath, not a hiss. */
function air(m: Mix, at: number, seconds: number, o: { gain?: number; from: number; to: number; rise?: number; send?: number }) {
  const [start, len] = m.span(at, seconds);
  const rise = (o.rise ?? 0.5) * seconds;
  const gain = (o.gain ?? 1) * 4;
  for (let ch = 0; ch < 2; ch++) {
    let low = 0;
    let band = 0;
    for (let i = 0; i < len; i++) {
      const t = i / m.sr;
      const fc = o.from * (o.to / o.from) ** (t / seconds);
      const f = 2 * Math.sin((Math.PI * fc) / m.sr);
      // a two-pole state-variable low-pass
      low += f * band;
      band += f * (m.noise() - low - 1.3 * band);
      const env = t < rise ? fadeIn(t, rise) : 0.5 + 0.5 * Math.cos((Math.PI * (t - rise)) / (seconds - rise));
      const v = low * env * gain;
      m.dry[ch][start + i] += v;
      m.send[ch][start + i] += v * (o.send ?? 0.2);
    }
  }
}

/** A fingertip on something solid: a very short, low "tok". */
function tick(m: Mix, at: number, o: { gain?: number; pitch?: number } = {}) {
  const f = o.pitch ?? 500;
  const gain = o.gain ?? 1;
  const [start, len] = m.span(at, 0.13);
  const d = Math.exp(-1 / (0.017 * m.sr));
  let e = gain;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / m.sr;
    // the pitch settles within a hundredth of a second, like a struck membrane
    ph += (TAU * f * (1 + 0.3 * Math.exp(-t / 0.006))) / m.sr;
    const v = Math.sin(ph) * e * fadeIn(t, 0.0015);
    e *= d;
    m.dry[0][start + i] += v;
    m.dry[1][start + i] += v;
  }
  thump(m, at, { gain: gain * 0.2, cutoff: 2600 });
}

/**
 * The room: a feedback delay network (eight delay lines that feed each other through a
 * reflection matrix) behind four all-pass filters that smear every onset into a dense cloud.
 * Smooth and small – it puts the notes into a space without washing them out.
 */
function room(input: [Float32Array, Float32Array], sr: number, time: number): [Float32Array, Float32Array] {
  const n = input[0].length;
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  const ms = (x: number) => Math.max(2, Math.round((x / 1000) * sr));
  const diffusers = [[4.77, 3.6, 12.73, 9.31], [5.11, 3.89, 11.93, 9.97]].map((row) => row.map((x) => ({ buf: new Float32Array(ms(x)), p: 0 })));
  const lens = [29.7, 37.1, 41.1, 43.7, 47.3, 53.9, 59.3, 67.1].map(ms);
  const lines = lens.map((l) => new Float32Array(l));
  const pos = new Int32Array(8);
  const fb = lens.map((l) => 10 ** ((-3 * l) / (time * sr)));
  const damp = new Float32Array(8);
  const tap = new Float32Array(8);
  const pre = ms(12);
  const lowCut = 1 - Math.exp((-TAU * 240) / sr);
  const highCut = 1 - Math.exp((-TAU * 6000) / sr);
  const lc = [0, 0];
  const hc = [0, 0];
  const x = [0, 0];
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < 2; ch++) {
      let v = i >= pre ? input[ch][i - pre] : 0;
      // what goes into the room has no rumble and no fizz
      lc[ch] += (v - lc[ch]) * lowCut;
      hc[ch] += (v - lc[ch] - hc[ch]) * highCut;
      v = hc[ch];
      for (const ap of diffusers[ch]) {
        const delayed = ap.buf[ap.p];
        const y = delayed - 0.6 * v;
        ap.buf[ap.p] = v + 0.6 * y;
        ap.p = (ap.p + 1) % ap.buf.length;
        v = y;
      }
      x[ch] = v;
    }
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      tap[k] = lines[k][pos[k]];
      sum += tap[k];
    }
    sum *= 0.25;
    for (let k = 0; k < 8; k++) {
      // each line hears all the others (a Householder reflection), a little darker every round
      damp[k] += (tap[k] - sum - damp[k]) * 0.62;
      lines[k][pos[k]] = damp[k] * fb[k] + x[k & 1] * 0.5;
      pos[k] = (pos[k] + 1) % lens[k];
    }
    out[0][i] = (tap[0] - tap[2] + tap[4] - tap[6]) * 1.25;
    out[1][i] = (tap[1] - tap[3] + tap[5] - tap[7]) * 1.25;
  }
  return out;
}

// ---------------------------------------------------------------- the sounds

/** D major pentatonic from A4: whatever follows whatever, it fits. */
const SCALE = [69, 71, 74, 76, 78, 81, 83, 86];

/** A right answer: two notes up. A run of right answers lifts them, step by step. */
const CORRECT: [number, number][] = [[74, 81], [76, 83], [78, 86], [81, 88]];

/** A chord played like a harp: one note after the other, a few hundredths apart. */
function strum(m: Mix, midis: number[], at: number, o: NoteOpts & { gap?: number } = {}) {
  midis.forEach((midi, i) => keys(m, midi, at + i * (o.gap ?? 0.028), { ...o, gain: (o.gain ?? 1) * (0.8 + (0.2 * i) / Math.max(1, midis.length - 1)), pan: ((i / Math.max(1, midis.length - 1)) * 2 - 1) * 0.35 }));
}

interface Sound {
  /** Tape length in seconds (the clip is trimmed to where it has faded). */
  seconds: number;
  /** How loud the clip is at its loudest sample, 0…1. */
  peak: number;
  /** How much room is mixed in, and how long the room rings (seconds). */
  room?: number;
  time?: number;
  /** A sound can come in several versions; `pick` says which one a number passed to `play` means. */
  versions?: number;
  pick?: (arg: number) => number;
  make(m: Mix, version: number): void;
}

const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v) || 0));

export const SOUNDS = {
  /** A key, a slider step, an option: a fingertip on wood. Heard most, so it is the quietest. */
  tap: {
    seconds: 0.2,
    peak: 0.13,
    make: (m) => tick(m, 0.002),
  },
  /** Playing with a visual: the marimba climbs the scale with every move. */
  pop: {
    seconds: 0.9,
    peak: 0.2,
    room: 0.5,
    time: 0.6,
    versions: SCALE.length,
    pick: (n) => Math.abs(Math.round(n) || 0) % SCALE.length,
    make: (m, v) => wood(m, SCALE[v], 0.002),
  },
  /** Right: two notes up, the second one rings. With a run of right answers they climb. */
  correct: {
    seconds: 2,
    peak: 0.4,
    room: 0.55,
    time: 0.9,
    versions: CORRECT.length,
    pick: (run) => clampInt(run - 1, 0, CORRECT.length - 1),
    make(m, v) {
      const [lo, hi] = CORRECT[v];
      keys(m, lo, 0.002, { gain: 0.8, ring: 0.7 });
      keys(m, hi, 0.095, { gain: 1, ring: 1.25 });
    },
  },
  /** Not yet: two muted notes stepping down – "uh-oh", said kindly. No buzzer. */
  wrong: {
    seconds: 0.8,
    peak: 0.26,
    room: 0.25,
    time: 0.4,
    make(m) {
      mute(m, 69, 0.002, { gain: 1 });
      mute(m, 66, 0.15, { gain: 0.85, ring: 1.3 });
    },
  },
  /** Something is uncovered: a soft fourth, more room than note. */
  reveal: {
    seconds: 2,
    peak: 0.24,
    room: 0.9,
    time: 1.1,
    make(m) {
      keys(m, 71, 0.002, { gain: 0.75, bright: 0.6 });
      keys(m, 76, 0.085, { gain: 0.9, bright: 0.6, ring: 1.3 });
    },
  },
  /** A hint appears: one clear note with its echo a fifth above. */
  hint: {
    seconds: 1.8,
    peak: 0.2,
    room: 0.8,
    time: 1,
    make(m) {
      keys(m, 81, 0.002, { gain: 1, bright: 0.55 });
      keys(m, 88, 0.075, { gain: 0.3, bright: 0.4 });
    },
  },
  /** Lux pops in: two drops, the second one higher. */
  boing: {
    seconds: 0.7,
    peak: 0.22,
    room: 0.4,
    time: 0.5,
    make(m) {
      bubble(m, 392, 660, 0.002, { len: 0.065, gain: 0.85 });
      bubble(m, 523, 932, 0.09, { len: 0.085 });
    },
  },
  /** Lux answers in the chat: one drop. */
  message: {
    seconds: 0.6,
    peak: 0.17,
    room: 0.4,
    time: 0.5,
    make: (m) => bubble(m, 494, 740, 0.002, { len: 0.08 }),
  },
  /** A run of right answers hits a milestone: the chord runs up. */
  streak: {
    seconds: 2,
    peak: 0.34,
    room: 0.6,
    time: 1,
    make(m) {
      [74, 78, 81, 86].forEach((midi, i) => keys(m, midi, 0.002 + i * 0.06, { gain: 0.65 + i * 0.12, ring: i === 3 ? 1.3 : 0.7, pan: (i - 1.5) * 0.25 }));
    },
  },
  /** A badge, a quest, a visual solved: a small chord and two notes on top. */
  achievement: {
    seconds: 2.4,
    peak: 0.4,
    room: 0.6,
    time: 1.1,
    make(m) {
      strum(m, [69, 74, 78], 0.002, { gain: 0.7, ring: 0.9 });
      keys(m, 81, 0.13, { gain: 0.85 });
      keys(m, 86, 0.24, { gain: 1, ring: 1.4 });
    },
  },
  /** The lesson is done: two chords, the second one opens upwards and stays for a moment. */
  complete: {
    seconds: 3,
    peak: 0.48,
    room: 0.6,
    time: 1.3,
    make(m) {
      strum(m, [67, 71, 74], 0.002, { gain: 0.75, ring: 0.8 });
      strum(m, [69, 74, 78, 81], 0.3, { gain: 0.95, ring: 1.2 });
      keys(m, 86, 0.46, { gain: 0.8, ring: 1.5, bright: 0.8 });
      pad(m, [50, 62, 69], 0.26, { gain: 0.5, attack: 0.22, hold: 0.25, release: 1.2 });
    },
  },
  /** A new level: three chords climbing home, and a few notes that keep going. */
  levelUp: {
    seconds: 3.6,
    peak: 0.5,
    room: 0.6,
    time: 1.5,
    make(m) {
      strum(m, [67, 71, 74], 0.002, { gain: 0.7, ring: 0.7 });
      strum(m, [69, 73, 76], 0.24, { gain: 0.8, ring: 0.7 });
      strum(m, [74, 78, 81, 86], 0.48, { gain: 1, ring: 1.4 });
      [[88, 0.74, -0.3], [86, 0.86, 0.3], [90, 0.98, 0]].forEach(([midi, at, pan]) => keys(m, midi, at, { gain: 0.4, bright: 0.5, pan, send: 0.5 }));
      pad(m, [50, 62, 66, 69], 0.44, { gain: 0.6, attack: 0.25, hold: 0.5, release: 1.5 });
    },
  },
  /** The streak flame catches: a breath that rises. */
  ignite: {
    seconds: 1.2,
    peak: 0.17,
    room: 0.5,
    time: 0.8,
    make(m) {
      air(m, 0.002, 0.42, { from: 260, to: 1700, rise: 0.65 });
      bubble(m, 220, 440, 0.05, { len: 0.3, gain: 0.45, send: 0.1 });
    },
  },
  /** The day counts: a bright chord with the tonic on top. */
  streakUp: {
    seconds: 2.8,
    peak: 0.44,
    room: 0.6,
    time: 1.2,
    make(m) {
      strum(m, [74, 78, 81], 0.002, { gain: 0.8, ring: 0.9 });
      keys(m, 86, 0.15, { gain: 1, ring: 1.5 });
      keys(m, 90, 0.31, { gain: 0.35, bright: 0.5, send: 0.5 });
      pad(m, [62, 69], 0.1, { gain: 0.4, attack: 0.2, hold: 0.2, release: 1.1 });
    },
  },
} satisfies Record<string, Sound>;

export type SoundName = keyof typeof SOUNDS;

/** Which version of a sound a number passed to `play` picks. */
export function versionOf(name: SoundName, arg = 0): number {
  const s: Sound = SOUNDS[name];
  return s.pick ? s.pick(arg) : 0;
}

/** Every sound in every version. */
export function allVersions(): [SoundName, number][] {
  return (Object.keys(SOUNDS) as SoundName[]).flatMap((name) => Array.from({ length: (SOUNDS[name] as Sound).versions ?? 1 }, (_, v): [SoundName, number] => [name, v]));
}

/** Computes one sound. A few milliseconds of work; lib/sound.ts keeps the result. */
export function render(name: SoundName, version = 0, sampleRate = 44100): Clip {
  const s: Sound = SOUNDS[name];
  const m = new Mix(sampleRate, s.seconds);
  s.make(m, version);
  const wet = s.room ? room(m.send, sampleRate, s.time ?? 1) : null;
  const out: [Float32Array, Float32Array] = [m.dry[0], m.dry[1]];
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = out[ch];
    // no rumble, no offset: nothing below what even headphones make something of
    const cut = 1 - Math.exp((-TAU * 60) / sampleRate);
    let low = 0;
    for (let i = 0; i < m.n; i++) {
      const v = d[i] + (wet ? wet[ch][i] * s.room! : 0);
      low += (v - low) * cut;
      d[i] = v - low;
      peak = Math.max(peak, Math.abs(d[i]));
    }
  }
  // cut the tape where the sound has faded (60 dB below its loudest), with a short fade-out
  let end = m.n;
  while (end > 1 && Math.abs(out[0][end - 1]) < peak * 0.001 && Math.abs(out[1][end - 1]) < peak * 0.001) end--;
  end = Math.min(m.n, end + Math.round(sampleRate * 0.02));
  const fade = Math.min(end, Math.round(sampleRate * 0.03));
  const scale = peak > 0 ? s.peak / peak : 0;
  const clip: Clip = { sampleRate, left: out[0].slice(0, end), right: out[1].slice(0, end) };
  for (const d of [clip.left, clip.right]) {
    for (let i = 0; i < end; i++) d[i] *= scale * (i >= end - fade ? 0.5 + 0.5 * Math.cos((Math.PI * (i - (end - fade))) / fade) : 1);
  }
  return clip;
}
