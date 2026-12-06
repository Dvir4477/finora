/**
 * Minimal i18n with no dependencies.
 * - Every string lives in he.json / en.json; components never hold copy.
 * - {name} placeholders are filled from vars.
 * - Plurals use Intl.PluralRules: key_one, key_two, key_other... (Hebrew has a dual form).
 * A third language = one more JSON file plus one entry in LANGUAGES.
 */
import he from './he.json';
import en from './en.json';

export type Lang = 'he' | 'en';
type Messages = Record<string, string>;

export const LANGUAGES: Record<Lang, { messages: Messages; dir: 'rtl' | 'ltr'; locale: string; label: string }> = {
  he: { messages: he, dir: 'rtl', locale: 'he-IL', label: 'עברית' },
  en: { messages: en, dir: 'ltr', locale: 'en-US', label: 'English' },
};

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function makeT(lang: Lang): Translate {
  const { messages, locale } = LANGUAGES[lang];
  const plural = new Intl.PluralRules(locale);
  return (key, vars = {}) => {
    let msg = messages[key];
    if (msg === undefined && typeof vars.count === 'number') {
      msg = messages[`${key}_${plural.select(vars.count)}`] ?? messages[`${key}_other`];
    }
    if (msg === undefined) {
      if (import.meta.env?.DEV) console.warn(`[i18n] missing "${key}" in ${lang}`);
      return key; // visible, so a missing string is caught in review
    }
    return msg.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  };
}

/** Pick the starting language from the browser, defaulting to Hebrew. */
export function detectLang(): Lang {
  const nav = typeof navigator !== 'undefined' ? navigator.language : 'he';
  return nav.toLowerCase().startsWith('he') ? 'he' : nav.toLowerCase().startsWith('en') ? 'en' : 'he';
}
