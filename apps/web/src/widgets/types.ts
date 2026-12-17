export interface WidgetViewProps<P = any, S = any> {
  params: P;
  state: S;
  dispatch(action: unknown): void;
  readOnly: boolean;
  locale: string;
  /** Result of the last check – used to colour options/marks (always paired with icons/text). */
  result?: 'ok' | 'bad' | null;
  /** The task's answer – handed over only once the task is over (solved or solution shown), for a closing reveal. */
  answer?: unknown;
  /** id of the element that labels the widget (the prompt) */
  labelledBy?: string;
  /** Submit shortcut (Enter in text inputs). */
  onSubmit?(): void;
}

export const tr = (locale: string, de: string, en: string) => (locale.startsWith('de') ? de : en);
