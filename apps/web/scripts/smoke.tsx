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

// Accounts set up: both balances confirmed against the bank, payday on the 10th
await store.reconcileAccount('checking', 1245000, today);
await store.reconcileAccount('cash', 30000, today);
await store.setSetting('payDay', 10);
const setUp = { ...(await snap()), payDay: 10 };

// A richer, separate dataset: card, installments, recurring rent, budget, backup date
const rich = createStore(memoryBackend());
await rich.init();
const visa = await rich.addCard({ name: 'Visa Family', last4: '4417', limitMinor: 1500000, billingDay: 10, accountId: 'checking' });
await rich.addTransaction({ type: 'expense', amountMinor: 120000, txDate: today, categoryId: 'shopping', accountId: 'checking', cardId: visa.id, installments: 12, description: 'Fridge' });
await rich.addTransaction({ type: 'expense', amountMinor: 41000, txDate: today, categoryId: 'dining', accountId: 'checking', cardId: visa.id });
await rich.addRecurringRule({ type: 'expense', amountMinor: 450000, categoryId: 'home', accountId: 'checking', description: 'Rent', frequency: 'monthly', startDate: `${today.slice(0, 7)}-01` }, today);
await rich.setBudget('dining', 60000);
const savings = await rich.addAccount({ name: 'Savings', type: 'savings', openingBalanceMinor: 0, openingDate: today });
await rich.addTransfer({ fromAccountId: 'checking', toAccountId: savings.id, amountMinor: 200000, date: today });
await rich.setBudget('home', 450000);
const richSnap: Snapshot = { categories: await rich.categories(), accounts: await rich.accounts(), transactions: await rich.transactions(),
  cards: await rich.cards(), recurringRules: await rich.recurringRules(), budgets: await rich.budgets(), lastBackupAt: new Date().toISOString() };

let lastHtml = '';
function render(lang: 'he' | 'en', theme: 'dark' | 'light', data: Snapshot, screen: ScreenId) {
  const html = renderToString(
    <SettingsProvider initialLang={lang} initialTheme={theme}>
      <DataProvider store={data === richSnap ? rich : store} initial={data}><App initialScreen={screen} /></DataProvider>
    </SettingsProvider>,
  );
  lastHtml = html;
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

    // Real data but accounts not confirmed → setup prompt instead of a made-up number
    assert.match(dash, lang === 'he' ? /עדכן את היתרות בחשבונות/ : /update your account balances/);

    // Accounts confirmed + payday → real free-to-spend: 12,450 + 300 = 12,750, nothing planned yet
    const ready = render(lang, theme, setUp, 'dashboard');
    assert.match(ready, lang === 'he' ? /נשאר לך להוציא עד המשכורת/ : /Left to spend until payday/);
    assert.match(ready, /12,750\.00/);
    assert.match(ready, lang === 'he' ? /ימים עד המשכורת|יום אחד עד המשכורת|יומיים עד המשכורת/ : /until payday/);
    // Adjustments are not income: this month's income is still the salary only
    assert.match(ready, /18,600\.00/);

    // Accounts screen
    const acc = render(lang, theme, setUp, 'accounts');
    assert.match(acc, lang === 'he' ? /FINORA לא מתחברת לבנק/ : /does not connect to your bank/);
    assert.match(acc, /12,450\.00/);
    assert.match(acc, lang === 'he' ? /חשבון עו״ש/ : /Checking account/);
    assert.match(render(lang, theme, empty, 'accounts'), lang === 'he' ? /היתרה עוד לא עודכנה/ : /Balance not updated yet/);

    // The adjustment shows in the list with its own label
    assert.match(render(lang, theme, setUp, 'transactions'), lang === 'he' ? /התאמת יתרה/ : /Balance adjustment/);

    // Cards: limit use from future charges, last 4 digits only
    const cardsPage = render(lang, theme, richSnap, 'cards');
    assert.match(cardsPage, /Visa Family ·4417/);
    assert.match(cardsPage, /15,000\.00/); // limit
    assert.match(cardsPage, lang === 'he' ? /לא נשמר מספר כרטיס/ : /No card number is stored/);

    // Transactions: installment label, card name, planned badge for future rent
    const txPage = render(lang, theme, richSnap, 'transactions');
    assert.match(txPage, lang === 'he' ? /תשלום 1 מתוך 12/ : /Installment 1 of 12/);
    assert.match(txPage, lang === 'he' ? /מתוכנן/ : /Planned/);
    assert.match(txPage, /Visa Family/);

    // Recurring
    const recPage = render(lang, theme, richSnap, 'recurring');
    assert.match(recPage, /Rent/);
    assert.match(recPage, lang === 'he' ? /כל חודש/ : /Every month/);

    // Budget: dining 410 of 600 (purchase date basis)
    const budPage = render(lang, theme, richSnap, 'budget');
    assert.match(budPage, /410\.00/);
    assert.match(budPage, /600\.00/);
    assert.match(budPage, /5,100\.00/); // total budget 600 + 4,500
    // Rent is fixed: it never gets a projected overrun (the old bug projected ₪18,750 on the 6th).
    assert.doesNotMatch(budPage, lang === 'he' ? /בית וחשבונות[^ש]*בקצב הזה/ : /Home & bills[^S]*At this pace/);

    // Transfer shows as a labelled pair; income/expense rows have an edit button
    assert.match(render(lang, theme, richSnap, 'transactions'), lang === 'he' ? /העברה אל Savings/ : /Transfer to Savings/);
    assert.match(lastHtml, lang === 'he' ? /aria-label="עריכת התנועה/ : /aria-label="Edit transaction/);

    // Settings: categories and legal links; legal pages render as drafts
    const setPage = render(lang, theme, richSnap, 'settings');
    assert.match(lastHtml, lang === 'he' ? /value="מזון וסופר"/ : /value="Groceries"/);
    assert.match(setPage, lang === 'he' ? /הצהרת נגישות/ : /Accessibility statement/);
    for (const doc of ['privacy', 'terms', 'accessibility'] as const) {
      assert.match(render(lang, theme, richSnap, doc), lang === 'he' ? /טיוטה/ : /Draft/);
    }
    // Import wizard is offered on the Import & export screen
    assert.match(render(lang, theme, richSnap, 'importExport'), lang === 'he' ? /ייבוא מקובץ בנק או כרטיס/ : /Import a bank or card file/);

    // Backup screen and mobile More menu
    assert.match(render(lang, theme, richSnap, 'importExport'), lang === 'he' ? /הורדת קובץ גיבוי/ : /Download backup file/);
    assert.match(render(lang, theme, richSnap, 'more'), lang === 'he' ? /כרטיסי אשראי/ : /Credit cards/);

    // Backup reminder shows without a backup, hides after one
    assert.match(render(lang, theme, full, 'dashboard'), lang === 'he' ? /עוד לא גיבית/ : /not backed up/);
    assert.doesNotMatch(render(lang, theme, richSnap, 'dashboard'), lang === 'he' ? /עוד לא גיבית/ : /not backed up/);

    // A planned screen says so
    assert.match(render(lang, theme, full, 'loans'), lang === 'he' ? /המסך הזה בתכנון/ : /This screen is planned/);
    // Update banner appears only after the service worker reports a new version
    assert.doesNotMatch(render(lang, theme, full, 'dashboard'), lang === 'he' ? /יש גרסה חדשה/ : /A new version/);
    console.log(`ok  ${lang} ${theme}`);
  }
}
// CSV: BOM for Excel, Hebrew headers, installments, no formula injection
const { transactionsCsv } = await import('../src/lib/csv.ts');
const { makeT } = await import('../src/i18n/index.ts');
await rich.addTransaction({ type: 'expense', amountMinor: 100, txDate: today, categoryId: 'other', accountId: 'cash', description: '=HYPERLINK("http://x")' });
const csv = transactionsCsv(await rich.transactions(), { categories: richSnap.categories, accounts: richSnap.accounts, cards: richSnap.cards! }, makeT('he'));
assert.ok(csv.startsWith('\uFEFFתאריך,תאריך חיוב,סוג,סכום'));
assert.match(csv, /,-100\.00,ILS,/);
assert.match(csv, /,1\/12,/);
assert.match(csv, /"'=HYPERLINK\(""http:\/\/x""\)"/);
console.log('ok  csv export');

const { setUpdateReady } = await import('../src/lib/pwa.ts');
setUpdateReady(() => {});
assert.match(render('he', 'dark', full, 'dashboard'), /יש גרסה חדשה של FINORA/);
assert.match(render('en', 'light', full, 'dashboard'), /A new version of FINORA is ready/);
console.log('ok  update banner');
console.log('smoke: all renders passed');
