/**
 * Computes the sounds off the main thread, so the first seconds of the app stay smooth.
 * lib/sound.ts starts it once and takes the clips as they come.
 */
import { render, type SoundName } from './synth.ts';

interface Job {
  sampleRate: number;
  list: [SoundName, number][];
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(message: unknown, transfer: Transferable[]): void; close(): void };

scope.onmessage = (e) => {
  for (const [name, version] of e.data.list) {
    const clip = render(name, version, e.data.sampleRate);
    scope.postMessage({ name, version, clip }, [clip.left.buffer, clip.right.buffer]);
  }
  scope.close();
};
