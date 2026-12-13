export type Lang = 'ru' | 'en';

export const LANGS: readonly Lang[] = ['ru', 'en'];

// Locale tags for Intl formatting (dates)
export const LOCALES: Record<Lang, string> = { ru: 'ru-RU', en: 'en-US' };

// A saved choice wins; otherwise Russian only for Russian-language browsers, English for everyone else
export function resolveLang(saved: string | null, languages: readonly string[]): Lang {
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  return languages.some(l => /^ru\b/i.test(l)) ? 'ru' : 'en';
}
