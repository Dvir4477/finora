/**
 * CSV export of transactions. UTF-8 with a byte-order mark so Excel shows Hebrew correctly;
 * amounts as plain decimals ("-18.50"), dates as YYYY-MM-DD, so the file imports cleanly anywhere.
 */
import { fromMinor } from '@finora/engine';
import type { AccountRow, CardRow, CategoryRow, TransactionRow } from '@finora/data';

const cell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v);
  // Quote when needed; neutralise leading = + - @ so spreadsheet apps never run a formula from a description.
  const safe = /^[=+@]/.test(s) || (/^-/.test(s) && Number.isNaN(Number(s))) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function transactionsCsv(
  txs: readonly TransactionRow[],
  lookups: { categories: readonly CategoryRow[]; accounts: readonly AccountRow[]; cards: readonly CardRow[] },
  t: (k: string, v?: Record<string, string | number>) => string,
): string {
  const name = (r?: { nameKey?: string; name?: string }) => (r ? (r.nameKey ? t(r.nameKey) : r.name ?? '') : '');
  const cat = new Map(lookups.categories.map((c) => [c.id, c]));
  const acc = new Map(lookups.accounts.map((a) => [a.id, a]));
  const card = new Map(lookups.cards.map((c) => [c.id, c]));
  const head = ['csv.date', 'csv.chargeDate', 'csv.type', 'csv.amount', 'csv.currency', 'csv.category', 'csv.account', 'csv.card', 'csv.description', 'csv.installment', 'csv.status'].map((k) => t(k));
  const rows = [...txs].sort((a, b) => a.txDate.localeCompare(b.txDate)).map((x) => [
    x.txDate, x.chargeDate, t(`txtype.${x.type}`), fromMinor(x.amountMinor, x.currency), x.currency,
    name(cat.get(x.categoryId ?? '')), name(acc.get(x.accountId)), x.cardId ? card.get(x.cardId)?.name ?? '' : '',
    x.description ?? '', x.installmentN ? `${x.installmentN}/${x.installmentCount}` : '', t(`status.${x.status}`),
  ]);
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Ask the browser to save a file. */
export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
