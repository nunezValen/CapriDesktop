/**
 * The languages, with no imports at all: settings and i18n both need them, and i18n imports settings
 * (a cycle that left isLang undefined while settings computed its default)
 */
export const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it', 'ja', 'ko', 'ru', 'zh'] as const
export type Lang = (typeof LANGS)[number]

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && (LANGS as readonly string[]).includes(x)
