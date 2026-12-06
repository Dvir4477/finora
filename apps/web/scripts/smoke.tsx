/**
 * Smoke test: renders the app to HTML with no browser, in Hebrew and English, dark and light,
 * on an empty store (demo dashboard), and on a store with real transactions (dashboard + transactions screen).
 * Catches crashes, missing translation keys and wrong numbers. Not a substitute for Playwright.
 */
import { renderToString } from 'react-dom/server';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '@finora/data';
import he from '../src/i18n/he.json' with { type: 'json' };
import en from '../src/i18n/en.json' with { type: 'json' };
import { SettingsProvider } from '../src/app/settings.tsx';
import { DataProvider, type Snapshot } from '../src/app/data.tsx';
import { App, type ScreenId } from '../src/app/App.tsx';
import { todayLocal } from '../src/features/transactions/Transactions.tsx';

const strip = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, '');
assert.deepEqual([...new Set(Object.keys(he).map(strip))].sort(), [...new Set(Object.keys(en).map(strip))].sort(), 'he/en keys differ');

const store = createStore(memoryBackend());
await store.init();
const snap = async (): Promise<Snapshot> => ({ categories: await store.categories(), accounts: await store.accounts(), transactions: await store.transactions() });
const empty = await snap();

const today = todayLocal();
await store.addTransaction({ type: 'income', amountMinor: 1860000, txDate: `${today.slice(0, 7)}-01`, categoryId: 'salary', accountId: 'checking' });
await store.addTransaction({ type: 'expense', amountMinor: 1850, txDate: today, categoryId: 'dining', accountId: 'checking', description: 'קפה ומאפה' });
await store.addTransaction({ type: 'expense', amountMinor: 52000, txDate: today, categoryId: 'groceries', accountId: 'cash' });
const full = await snap();

function render(lang: 'he' | 'en', theme: 'dark' | 'light', data: Snapshot, screen: ScreenId) {
  const html = renderToString(
    <SettingsProvider initialLang={lang} initialTheme={theme}>
      <DataProvider store={store} initial={data}><App initialScreen={screen} /></DataProvider>
    </SettingsProvider>,
  );
  const text = html.replace(/<[^>]+>/g, ' ');
  assert.ok(!/\b(nav|top|hero|kpi|planned|footer|tx|err|dash|cat|acc|mnav)\.[a-zA-Z.]+/.test(text), `${lang} ${screen}: untranslated key in output`);
  return text;
}

for (const lang of ['he', 'en'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    // Empty store → demo dashboard with banner
    const demo = render(lang, theme, empty, 'dashboard');
    assert.match(demo, lang === 'he' ? /אלה נתוני הדגמה/ : /These are demo numbers/);
    assert.match(demo, /4,280/);

    // Real data → this month's totals from the user's transactions
    const dash = render(lang, theme, full, 'dashboard');
    assert.doesNotMatch(dash, lang === 'he' ? /אלה נתוני הדגמה/ : /These are demo numbers/);
    assert.match(dash, /18,600/); // income
    assert.match(dash, /538\.50/); // expenses 18.50 + 520.00

    // Transactions screen
    const tx = render(lang, theme, full, 'transactions');
    assert.match(tx, lang === 'he' ? /3 תנועות/ : /3 transactions/);
    assert.match(tx, /קפה ומאפה/);
    assert.match(tx, lang === 'he' ? /מזון וסופר/ : /Groceries/);
    assert.match(tx, /−\s*\u200F?₪?\s*18\.50/);
    assert.doesNotMatch(tx, lang === 'he' ? /מזון וסופר\s+מזון וסופר/ : /Groceries\s+Groceries/); // no repeated name

    // Empty transactions screen
    assert.match(render(lang, theme, empty, 'transactions'), lang === 'he' ? /עוד אין תנועות/ : /No transactions yet/);

    // A planned screen says so
    assert.match(render(lang, theme, full, 'loans'), lang === 'he' ? /המסך הזה בתכנון/ : /This screen is planned/);
    // Update banner appears only after the service worker reports a new version
    assert.doesNotMatch(render(lang, theme, full, 'dashboard'), lang === 'he' ? /יש גרסה חדשה/ : /A new version/);
    console.log(`ok  ${lang} ${theme}`);
  }
}
const { setUpdateReady } = await import('../src/lib/pwa.ts');
setUpdateReady(() => {});
assert.match(render('he', 'dark', full, 'dashboard'), /יש גרסה חדשה של FINORA/);
assert.match(render('en', 'light', full, 'dashboard'), /A new version of FINORA is ready/);
console.log('ok  update banner');
console.log('smoke: all renders passed');
