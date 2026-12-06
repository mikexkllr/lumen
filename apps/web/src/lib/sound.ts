/**
 * Plays Lumen's sounds. The sounds themselves are computed in lib/synth.ts (no audio files,
 * no network): each is a short stereo clip, built once – in a worker, so nothing stutters –
 * and from then on only played back.
 *
 * The same audio graph carries Lux's voice (lib/voice.ts): while Lux speaks, the effects
 * step back, and an analyser on the voice bus drives Lux's mouth.
 */
import { allVersions, render, versionOf, type Clip, type SoundName } from './synth.ts';

export type { SoundName };

export interface AudioRig {
  ctx: AudioContext;
  /** Effects go here. */
  sfx: GainNode;
  /** Lux's voice goes here. */
  voice: GainNode;
  analyser: AnalyserNode;
}

let rig: AudioRig | null = null;

function buildRig(ctx: AudioContext): AudioRig {
  // Lux's voice: evened out a little, and measured for his mouth
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -16;
  out.knee.value = 14;
  out.ratio.value = 5;
  out.attack.value = 0.003;
  out.release.value = 0.22;
  out.connect(ctx.destination);
  const voice = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  voice.connect(analyser);
  analyser.connect(out);
  // the effects are mixed as they should sound; the limiter only catches several at once
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 3;
  limit.ratio.value = 20;
  limit.attack.value = 0.002;
  limit.release.value = 0.12;
  limit.connect(ctx.destination);
  const sfx = ctx.createGain();
  sfx.connect(limit);
  return { ctx, sfx, voice, analyser };
}

/** The app's audio graph; null where there is no Web Audio (tests, very old browsers). */
export function audioRig(): AudioRig | null {
  if (rig) return rig;
  const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    rig = buildRig(new AC({ latencyHint: 'interactive' }));
  } catch {
    rig = null;
  }
  return rig;
}

/** Browsers start audio suspended until the learner touches the page: wake it on the first touch or key. */
export function unlockAudio(): void {
  const ctx = rig?.ctx;
  if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {});
}
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, () => { audioRig(); unlockAudio(); }, { passive: true, capture: true });
}

/** Effects step back while Lux speaks. */
export function duck(on: boolean): void {
  if (!rig) return;
  const t = rig.ctx.currentTime;
  rig.sfx.gain.cancelScheduledValues(t);
  rig.sfx.gain.setTargetAtTime(on ? 0.35 : 1, t, 0.08);
}

// ---------------------------------------------------------------- the clips

const clips = new Map<string, Clip>();
const buffers = new Map<string, AudioBuffer>();
let warmed = false;

/** Has the worker compute every sound; until a clip has arrived, `buffer` computes it on the spot. */
function warm(sampleRate: number): void {
  if (warmed) return;
  warmed = true;
  if (typeof Worker === 'undefined') return;
  try {
    const worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ name: SoundName; version: number; clip: Clip }>) => {
      const key = `${e.data.name}:${e.data.version}`;
      if (!buffers.has(key)) clips.set(key, e.data.clip);
    };
    worker.onerror = () => worker.terminate();
    worker.postMessage({ sampleRate, list: allVersions() });
  } catch {
    /* no worker: the sounds are computed when they are first played */
  }
}

function buffer(r: AudioRig, name: SoundName, version: number): AudioBuffer {
  const key = `${name}:${version}`;
  let b = buffers.get(key);
  if (!b) {
    const clip = clips.get(key) ?? render(name, version, r.ctx.sampleRate);
    b = r.ctx.createBuffer(2, clip.left.length, clip.sampleRate);
    b.getChannelData(0).set(clip.left);
    b.getChannelData(1).set(clip.right);
    buffers.set(key, b);
    clips.delete(key);
  }
  return b;
}

/**
 * Plays a sound – if sounds are on. Some take a number: `correct` the length of the run of
 * right answers, `pop` the count of moves.
 */
export function play(enabled: boolean, name: SoundName, arg?: number) {
  if (!enabled) return;
  try {
    const r = audioRig();
    if (!r) return;
    unlockAudio();
    // a sound asked for before the learner ever touched the page would pile up and play late
    if (r.ctx.state !== 'running' && (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
    warm(r.ctx.sampleRate);
    const src = r.ctx.createBufferSource();
    src.buffer = buffer(r, name, versionOf(name, arg));
    // no two taps of a real finger sound the same
    if (name === 'tap') src.playbackRate.value = 0.985 + Math.random() * 0.03;
    src.connect(r.sfx);
    src.start();
  } catch {
    /* audio not available */
  }
}

export function vibrate(enabled: boolean, pattern: number | number[]) {
  if (enabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
