/** Autonyms are available before a pack loads, even without Intl.DisplayNames. */
export const languages = {
  en: 'English', de: 'Deutsch', es: 'Español', it: 'Italiano', pt: 'Português', fr: 'Français',
  nl: 'Nederlands', pl: 'Polski', ro: 'Română', sv: 'Svenska', tr: 'Türkçe', uk: 'Українська',
  bg: 'Български', hr: 'Hrvatski', cs: 'Čeština', da: 'Dansk', et: 'Eesti', fi: 'Suomi', el: 'Ελληνικά',
  hu: 'Magyar', ga: 'Gaeilge', lv: 'Latviešu', lt: 'Lietuvių', mt: 'Malti', sk: 'Slovenčina', sl: 'Slovenščina',
  ru: 'Русский', hi: 'हिन्दी', id: 'Bahasa Indonesia', vi: 'Tiếng Việt', zh: '简体中文', ja: '日本語', ko: '한국어',
} as const;
export type UiLocale = keyof typeof languages;

// Never interpolate an arbitrary locale from a client into a model instruction.
const instructions: Record<UiLocale, string> = {
  en: 'English', de: 'German', es: 'Spanish', it: 'Italian', pt: 'Portuguese', fr: 'French',
  nl: 'Dutch', pl: 'Polish', ro: 'Romanian', sv: 'Swedish', tr: 'Turkish', uk: 'Ukrainian',
  bg: 'Bulgarian', hr: 'Croatian', cs: 'Czech', da: 'Danish', et: 'Estonian', fi: 'Finnish', el: 'Greek',
  hu: 'Hungarian', ga: 'Irish', lv: 'Latvian', lt: 'Lithuanian', mt: 'Maltese', sk: 'Slovak', sl: 'Slovenian',
  ru: 'Russian', hi: 'Hindi', id: 'Indonesian', vi: 'Vietnamese', zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean',
};

export function instructionLanguage(tag: string): string {
  const language = tag.split('-')[0].toLowerCase();
  return Object.hasOwn(instructions, language) ? instructions[language as UiLocale] : instructions.en;
}
