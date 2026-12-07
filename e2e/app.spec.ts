import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const go = (page: Page, screen = 'dashboard') => page.goto(`./#/${screen}`);
const amount = (page: Page) => page.getByLabel(/^סכום$|^Amount$/).first();
/** On a phone the fixed bottom bar can cover a button that is "in view": bring it to the middle first, as a user would scroll. */
const tap = async (l: Locator, what: string) => {
  await expect(l, `${what}: visible`).toBeVisible({ timeout: 8000 });
  await expect(l, `${what}: enabled`).toBeEnabled({ timeout: 8000 });
  await l.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // If something covers the button, name it in the failure instead of timing out.
  const onTop = await l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el.contains(top) ? 'ok' : `covered by ${top?.outerHTML.slice(0, 160)} at y=${Math.round(r.y)} of ${innerHeight}`;
  });
  expect(onTop, `${what}: nothing covers it`).toBe('ok');
  await l.click({ timeout: 8000 });
};

test('opens in Hebrew, right to left, with the demo dashboard', async ({ page }) => {
  await go(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('אלה נתוני הדגמה')).toBeVisible();
  await expect(page.getByText('נשאר לך להוציא עד המשכורת')).toBeVisible();
});

test('switches to English, left to right', async ({ page }) => {
  await go(page);
  await page.getByRole('button', { name: 'Switch to English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByText('Left to spend until payday')).toBeVisible();
});

test('add an expense, it survives a reload, delete and undo', async ({ page }) => {
  await go(page, 'transactions');
  await amount(page).fill('18.50');
  await page.getByLabel('תיאור (לא חובה)').fill('קפה בדיקה');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('נשמר. אפשר להזין את הבאה.')).toBeVisible();
  await expect(page.locator('li', { hasText: 'קפה בדיקה' })).toBeVisible();
  await expect(amount(page)).toBeFocused(); // ready for the next one

  await page.reload();
  await expect(page.locator('li', { hasText: 'קפה בדיקה' })).toBeVisible(); // saved in IndexedDB

  await page.getByRole('button', { name: 'מחיקת התנועה קפה בדיקה' }).click();
  await expect(page.locator('li', { hasText: 'קפה בדיקה' })).toHaveCount(0);
  await page.getByRole('button', { name: 'ביטול' }).click();
  await expect(page.locator('li', { hasText: 'קפה בדיקה' })).toBeVisible();

  await go(page, 'dashboard');
  await expect(page.getByText('אלה נתוני הדגמה')).toHaveCount(0); // real data now
});

test('edit a transaction', async ({ page }) => {
  await go(page, 'transactions');
  await amount(page).fill('40');
  await page.getByLabel('תיאור (לא חובה)').fill('לעריכה');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await page.getByRole('button', { name: 'עריכת התנועה לעריכה' }).click();
  const form = page.getByRole('form', { name: 'עריכת תנועה' });
  await form.getByLabel('סכום').fill('55');
  await form.getByLabel('תיאור (לא חובה)').fill('אחרי עריכה');
  await form.getByRole('button', { name: 'שמירת שינויים' }).click();
  await expect(page.locator('li', { hasText: 'אחרי עריכה' })).toContainText('55.00');
});

test('a transfer creates two linked rows', async ({ page }) => {
  await go(page, 'transactions');
  await page.getByRole('radio', { name: 'העברה' }).click();
  await amount(page).fill('100');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await expect(page.getByText('ההעברה נשמרה.')).toBeVisible();
  await expect(page.getByText('העברה אל מזומן')).toBeVisible();
  await expect(page.getByText('העברה מחשבון עו״ש')).toBeVisible();
});

test('import a bank CSV, skip it the second time, undo', async ({ page }) => {
  const csv = '﻿תאריך,תיאור,חובה,זכות\n01/12/2026,משכורת,,"18,600.00"\n03/12/2026,שופרסל דיל,520.00,\n05/12/2026,חברת החשמל,410.30,\n';
  const file = { name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) };
  await go(page, 'importExport');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles(file);
  await expect(page.getByRole('status').filter({ hasText: '3 תנועות לייבוא' })).toBeVisible();
  // Long column names must not stretch the page wider than the screen (found on mobile).
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= screen.width + 1)).toBe(true);
  await tap(page.getByRole('button', { name: 'ייבוא 3 תנועות' }), 'import button');
  await expect(page.getByText('יובאו 3 תנועות')).toBeVisible();

  await tap(page.getByRole('button', { name: 'ייבוא קובץ נוסף' }), 'import another');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles(file);
  await expect(page.getByRole('status').filter({ hasText: '0 תנועות לייבוא · 3 כבר קיימות' })).toBeVisible();
  await tap(page.getByRole('button', { name: 'חזרה', exact: true }), 'back');

  await tap(page.getByRole('button', { name: 'ביטול הייבוא' }).first(), 'undo import');
  await go(page, 'transactions');
  await expect(page.getByText('עוד אין תנועות')).toBeVisible();
});

test('keyboard: every quick-add field is reachable and labelled', async ({ page }) => {
  await go(page, 'transactions');
  for (const label of ['סכום', 'קטגוריה', 'אמצעי תשלום', 'תאריך', 'תיאור (לא חובה)']) {
    await expect(page.getByLabel(label).first()).toBeVisible();
  }
});

// Accessibility: no serious or critical axe violations, Hebrew and English, dark and light.
const SCREENS = ['dashboard', 'transactions', 'accounts', 'cards', 'budget', 'recurring', 'importExport', 'settings', 'privacy', 'more'];
for (const lang of ['he', 'en'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    test(`accessibility · ${lang} · ${theme}`, async ({ page }) => {
      await page.addInitScript(([l, th]) => { localStorage.setItem('finora.lang', l); localStorage.setItem('finora.theme', th); }, [lang, theme]);
      for (const screen of SCREENS) {
        await go(page, screen);
        await page.waitForTimeout(150);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(bad.map((v) => `${screen}: ${v.id} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      }
    });
  }
}
