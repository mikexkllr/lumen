import { describe, expect, it } from 'vitest';
import { allVersions, render, SOUNDS, versionOf, type SoundName } from '../src/lib/synth.ts';

/** What a gentle (one-pole) high-pass at a frequency leaves of a clip's energy: enough to tell bright from warm. */
function shareAbove(x: Float32Array, hz: number, sampleRate: number): number {
  const a = Math.exp((-2 * Math.PI * hz) / sampleRate);
  let low = 0;
  let high = 0;
  let all = 0;
  for (const v of x) {
    low = a * low + (1 - a) * v;
    high += (v - low) ** 2;
    all += v * v;
  }
  return high / all;
}

describe('the sounds', () => {
  const clips = allVersions().map(([name, version]) => ({ name, version, clip: render(name, version) }));

  it('every sound in every version is a clean clip', () => {
    expect(clips.length).toBeGreaterThan(Object.keys(SOUNDS).length);
    for (const { name, version, clip } of clips) {
      const id = `${name}:${version}`;
      const { left, right } = clip;
      expect(left.length, id).toBe(right.length);
      expect(left.length / clip.sampleRate, id).toBeGreaterThan(0.05);
      let peak = 0;
      let jump = 0;
      let finite = true;
      for (let i = 0; i < left.length; i++) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) finite = false;
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
        if (i) jump = Math.max(jump, Math.abs(left[i] - left[i - 1]));
      }
      expect(finite, id).toBe(true);
      // as loud as it was mixed, never near clipping
      expect(peak, id).toBeCloseTo(SOUNDS[name].peak, 2);
      expect(peak, id).toBeLessThanOrEqual(0.5);
      // starts and ends in silence, and never jumps: no clicks
      expect(Math.abs(left[0]), id).toBeLessThan(0.002);
      expect(Math.abs(left[left.length - 1]), id).toBeLessThan(0.0005);
      expect(jump, id).toBeLessThan(0.2);
    }
  });

  it('nothing is shrill: little is left above 3 kHz', () => {
    for (const { name, version, clip } of clips) expect(shareAbove(clip.left, 3000, clip.sampleRate), `${name}:${version}`).toBeLessThan(0.15);
  });

  it('what is heard most is the quietest and shortest', () => {
    const tap = render('tap');
    expect(SOUNDS.tap.peak).toBeLessThan(SOUNDS.correct.peak / 2);
    expect(tap.left.length / tap.sampleRate).toBeLessThan(0.2);
    for (const name of ['complete', 'levelUp'] as SoundName[]) expect(SOUNDS[name].peak).toBeGreaterThan(SOUNDS.correct.peak);
  });

  it('a clip is the same every time and follows the sample rate', () => {
    expect(render('complete').left).toEqual(render('complete').left);
    const a = render('correct', 0, 44100);
    const b = render('correct', 0, 48000);
    expect(b.sampleRate).toBe(48000);
    expect(b.left.length / 48000).toBeCloseTo(a.left.length / 44100, 1);
  });

  it('a run of right answers climbs and then stays', () => {
    expect([undefined, 0, 1, 2, 3, 4, 5, 40].map((run) => versionOf('correct', run))).toEqual([0, 0, 0, 1, 2, 3, 3, 3]);
    expect([0, 1, 7, 8, 9].map((n) => versionOf('pop', n))).toEqual([0, 1, 7, 0, 1]);
    expect(versionOf('complete', 3)).toBe(0);
  });
});
