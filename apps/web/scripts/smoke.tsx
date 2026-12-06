/**
 * Smoke test: renders the app to HTML in both languages and both themes, with no browser.
 * Catches crashes, missing translation keys and wrong numbers. Not a substitute for Playwright.
 */
import { renderToString } from 'react-dom/server';
import assert from 'node:assert/strict';
import he from '../src/i18n/he.json' with { type: 'json' };
import en from '../src/i18n/en.json' with { type: 'json' };
import { SettingsProvider } from '../src/app/settings.tsx';
import { App } from '../src/app/App.tsx';

// Every Hebrew key exists in English and vice versa (plural forms may differ by language).
const strip = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '');
assert.deepEqual([...new Set(Object.keys(he).map(strip))].sort(), [...new Set(Object.keys(en).map(strip))].sort(), 'he/en keys differ');

for (const lang of ['he', 'en'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    const html = renderToString(<SettingsProvider initialLang={lang} initialTheme={theme}><App /></SettingsProvider>);
    const text = html.replace(/<[^>]+>/g, ' ');
    assert.ok(!/\b(nav|top|hero|kpi|planned|footer)\.[a-zA-Z.]+/.test(text), `${lang}: untranslated key in output`);
    if (lang === 'he') {
      assert.match(text, /נשאר לך להוציא עד המשכורת/);
      assert.match(text, /4,280/);        // safe to spend, from the engine
      assert.match(text, /26 ימים עד המשכורת/); // Hebrew plural
      assert.match(text, /18,600/);       // income
      assert.match(text, /6,420/);        // expenses: the savings transfer is not counted
    } else {
      assert.match(text, /Left to spend until payday/);
      assert.match(text, /₪4,280\.00/);
      assert.match(text, /26 days until payday/);
      assert.match(text, /65%/);          // savings rate = (18,600 − 6,420) / 18,600 = 65.5%
    }
    console.log(`ok  ${lang} ${theme}  (${html.length.toLocaleString()} chars of HTML)`);
  }
}
console.log('smoke: all renders passed');
