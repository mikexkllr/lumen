import { useSyncExternalStore } from 'react';
import type { Settings } from './settings.ts';

type Theme = Settings['theme'];
const system = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function subscribe(notify: () => void) {
  if (!system) return () => {};
  if (typeof system.addEventListener === 'function') {
    system.addEventListener('change', notify);
    return () => system.removeEventListener('change', notify);
  }
  // Older Android WebViews expose the original MediaQueryList API.
  system.addListener(notify);
  return () => system.removeListener(notify);
}

export function resolvedTheme(choice: Theme) {
  return choice === 'system' ? (system?.matches ? 'dark' : 'light') : choice;
}

/** Follow changes to the device while Lumen is open without overriding a manual choice. */
export function useResolvedTheme(choice: Theme) {
  return useSyncExternalStore(subscribe, () => resolvedTheme(choice));
}
