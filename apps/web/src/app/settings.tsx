/**
 * App-wide display settings: language, theme, privacy mode.
 * Language and format region are separate on purpose (an English speaker in Israel
 * still wants ₪ and Sunday as the first day); region settings join this later.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { formatMoney, type Minor } from '@finora/engine';
import { LANGUAGES, detectLang, makeT, type Lang, type Translate } from '../i18n/index.ts';

export type Theme = 'dark' | 'light';

interface Settings {
  lang: Lang;
  theme: Theme;
  privacy: boolean;
  baseCurrency: string;
  t: Translate;
  money: (minor: Minor, currency?: string) => string;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  setPrivacy: (p: boolean) => void;
}

const Ctx = createContext<Settings | null>(null);

// Light per-device preferences only. Financial data never goes to localStorage.
function load<T extends string>(key: string, fallback: T): T {
  try { return (localStorage.getItem(`finora.${key}`) as T) || fallback; } catch { return fallback; }
}
function save(key: string, value: string) {
  try { localStorage.setItem(`finora.${key}`, value); } catch { /* storage unavailable: keep in memory */ }
}

export function SettingsProvider({ children, initialLang, initialTheme }: { children: ReactNode; initialLang?: Lang; initialTheme?: Theme }) {
  const [lang, setLangState] = useState<Lang>(() => initialLang ?? load<Lang>('lang', detectLang()));
  const [theme, setThemeState] = useState<Theme>(() => initialTheme ?? load<Theme>('theme', 'dark'));
  const [privacy, setPrivacy] = useState(false);
  const baseCurrency = 'ILS';

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = LANGUAGES[lang].dir;
    root.dataset.theme = theme;
  }, [lang, theme]);

  const value = useMemo<Settings>(() => {
    const locale = LANGUAGES[lang].locale;
    return {
      lang, theme, privacy, baseCurrency,
      t: makeT(lang),
      money: (minor, currency = baseCurrency) => formatMoney(minor, currency, locale, { hide: privacy }),
      setLang: (l) => { setLangState(l); save('lang', l); },
      setTheme: (t) => { setThemeState(t); save('theme', t); },
      setPrivacy,
    };
  }, [lang, theme, privacy]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSettings must be used inside SettingsProvider');
  return s;
}
