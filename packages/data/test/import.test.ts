import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeText, parseCsv, parseHtmlTable, readXlsx, readTable, parseFlexibleDate, parseFlexibleAmount,
  findHeaderRow, guessMapping, buildRows, rowHashes, suggestCategory, learnCategories, type Mapping,
} from '../src/import.ts';
import { createStore, memoryBackend, DEFAULT_CATEGORIES } from '../src/store.ts';

/** Windows-1255 encoder for Hebrew + ASCII, to build an old-style Israeli bank file. */
function cp1255(s: string): Uint8Array {
  return new Uint8Array([...s].map((ch) => {
    const c = ch.codePointAt(0)!;
    if (c >= 0x5d0 && c <= 0x5ea) return 0xe0 + (c - 0x5d0);
    if (c < 0x80) return c;
    throw new Error('char not in test encoder: ' + ch);
  }));
}

/** Minimal XLSX writer (deflate via CompressionStream) — enough to test the reader. */
async function makeXlsx(rows: (string | number)[][]): Promise<Uint8Array> {
  const strings: string[] = [];
  const si = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1; } return i; };
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) =>
    typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const shared = `<?xml version="1.0"?><sst>${strings.map((s) => `<si><t>${s.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`;
  const files: [string, Uint8Array][] = [['xl/sharedStrings.xml', new TextEncoder().encode(shared)], ['xl/worksheets/sheet1.xml', new TextEncoder().encode(sheet)]];
  const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let offset = 0;
  for (const [name, raw] of files) {
    const data = new Uint8Array(await new Response(new Blob([new Uint8Array(raw)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const nm = new TextEncoder().encode(name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, 8, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, 8, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    parts.push(new Uint8Array(lh.buffer), nm, data); central.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0)); let p = 0;
  for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

test('decodes UTF-8 with BOM and Windows-1255', () => {
  assert.equal(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('שלום')])), 'שלום');
  assert.equal(decodeText(cp1255('תאריך,סכום')), 'תאריך,סכום');
});

test('dates in the formats banks use, and Excel serials', () => {
  assert.equal(parseFlexibleDate('31/12/2026'), '2026-12-31');
  assert.equal(parseFlexibleDate('01/02/26'), '2026-02-01');
  assert.equal(parseFlexibleDate('1.2.2026'), '2026-02-01');
  assert.equal(parseFlexibleDate('2026-12-31'), '2026-12-31');
  assert.equal(parseFlexibleDate('31-12-2026 10:22'), '2026-12-31');
  assert.equal(parseFlexibleDate('46022'), '2025-12-31'); // Excel serial
  assert.equal(parseFlexibleDate('02/01/2026', true), '2026-02-01'); // US month-first
  assert.equal(parseFlexibleDate('31/02/2026'), null);
  assert.equal(parseFlexibleDate('סה"כ'), null);
});

test('amounts in the formats banks use', () => {
  assert.equal(parseFlexibleAmount('1,250.90'), 125090);
  assert.equal(parseFlexibleAmount('₪ 1,250.90'), 125090);
  assert.equal(parseFlexibleAmount('-18.5'), -1850);
  assert.equal(parseFlexibleAmount('1250.90-'), -125090);
  assert.equal(parseFlexibleAmount('(42.00)'), -4200);
  assert.equal(parseFlexibleAmount('1.250,90'), 125090);
  assert.equal(parseFlexibleAmount('12.345'), 1234); // extra decimals are cut at the agora
  assert.equal(parseFlexibleAmount(''), null);
  assert.equal(parseFlexibleAmount('abc'), null);
});

test('CSV: separators and quotes', () => {
  assert.deepEqual(parseCsv('a;b;c\n1;"x;y";3\n'), [['a', 'b', 'c'], ['1', 'x;y', '3']]);
  assert.deepEqual(parseCsv('a,b\r\n"say ""hi""",2'), [['a', 'b'], ['say "hi"', '2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

const BANK_CSV = [
  'עובר ושב - פירוט תנועות',
  '',
  'תאריך,תאריך ערך,תיאור,אסמכתא,חובה,זכות,יתרה',
  '01/12/2026,01/12/2026,משכורת,1001,,"18,600.00","20,100.00"',
  '03/12/2026,03/12/2026,שופרסל דיל,1002,520.00,,"19,580.00"',
  '03/12/2026,03/12/2026,שופרסל דיל,1003,520.00,,"19,060.00"',
  '05/12/2026,05/12/2026,חברת החשמל,1004,410.30,,"18,649.70"',
  ',,סה"כ,,"1,450.30","18,600.00",',
].join('\n');

test('a bank file in Windows-1255 with debit/credit columns', async () => {
  const table = await readTable('bank.csv', cp1255(BANK_CSV.replace(/"/g, '"')));
  const h = findHeaderRow(table);
  assert.equal(h, 1); // the empty line is dropped; row 0 is the title
  const map = guessMapping(table[h]);
  assert.equal(table[h][map.date!], 'תאריך');
  assert.equal(table[h][map.description!], 'תיאור');
  assert.equal(table[h][map.debit!], 'חובה');
  assert.equal(table[h][map.credit!], 'זכות');
  const rows = buildRows(table, h, map as Mapping);
  const ok = rows.filter((r) => r.status === 'ok');
  assert.deepEqual(ok.map((r) => r.amountMinor), [1860000, -52000, -52000, -41030]);
  assert.equal(rows.at(-1)!.status, 'skipped'); // the totals line
  // Two identical purchases on one day are two rows, with different hashes
  const hashes = rowHashes('acc:checking', ok);
  assert.notEqual(hashes[1], hashes[2]);
  assert.deepEqual(rowHashes('acc:checking', ok), hashes); // stable on re-import
});

test('a card statement as an HTML "xls", with charge amount and charge date', async () => {
  const html = `<html><body><table>
    <tr><th>תאריך עסקה</th><th>שם בית העסק</th><th>סכום עסקה</th><th>סכום חיוב</th><th>תאריך חיוב</th></tr>
    <tr><td>02/12/2026</td><td>ארומה &amp; קפה</td><td>41.00</td><td>41.00</td><td>10/12/2026</td></tr>
    <tr><td>04/12/2026</td><td>מקרר - תשלום 1 מתוך 12</td><td>1,200.00</td><td>100.00</td><td>10/12/2026</td></tr>
    <tr><td>05/12/2026</td><td>החזר זיכוי</td><td>-50.00</td><td>-50.00</td><td>10/12/2026</td></tr>
  </table></body></html>`;
  const table = await readTable('card.xls', new TextEncoder().encode(html));
  const map = guessMapping(table[0]);
  assert.equal(table[0][map.amount!], 'סכום חיוב'); // what the bank actually pays
  assert.equal(table[0][map.chargeDate!], 'תאריך חיוב');
  assert.equal(table[0][map.date!], 'תאריך עסקה');
  const rows = buildRows(table, 0, map as Mapping, { invert: true }); // card: purchases are positive in the file
  assert.deepEqual(rows.map((r) => [r.description, r.amountMinor, r.chargeDate]), [
    ['ארומה & קפה', -4100, '2026-12-10'], ['מקרר - תשלום 1 מתוך 12', -10000, '2026-12-10'], ['החזר זיכוי', 5000, '2026-12-10'],
  ]);
});

test('an .xlsx file with an Excel date serial', async () => {
  const bytes = await makeXlsx([['Date', 'Description', 'Amount'], [46022, 'Coffee', -18.5], ['01/01/2027', 'Salary', 18600]]);
  const table = await readXlsx(bytes);
  assert.deepEqual(table[0], ['Date', 'Description', 'Amount']);
  const rows = buildRows(table, findHeaderRow(table), guessMapping(table[0]) as Mapping);
  assert.deepEqual(rows.map((r) => [r.txDate, r.amountMinor]), [['2025-12-31', -1850], ['2027-01-01', 1860000]]);
});

test('rows without a valid date or amount are errors, not guesses', () => {
  const rows = buildRows([['date', 'desc', 'amount'], ['32/13/2026', 'x', '5'], ['01/12/2026', 'y', 'abc']], 0, { date: 0, description: 1, amount: 2 });
  assert.deepEqual(rows.map((r) => [r.status, r.error]), [['error', 'date'], ['error', 'amount']]);
});

test('categories: learned choices first, then keywords, then other', () => {
  const kinds = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c.kind as 'income' | 'expense']));
  const learned = learnCategories([{ description: 'שופרסל דיל', categoryId: 'shopping', createdAt: '2026-01-01' }]);
  assert.equal(suggestCategory('שופרסל  דיל', 'expense', learned, kinds), 'shopping'); // the user's own choice wins
  assert.equal(suggestCategory('רמי לוי שיווק', 'expense', learned, kinds), 'groceries');
  assert.equal(suggestCategory('PAZ פז אילת', 'expense', learned, kinds), 'transport');
  assert.equal(suggestCategory('NETFLIX.COM', 'expense', learned, kinds), 'leisure');
  assert.equal(suggestCategory('משכורת דצמבר', 'income', learned, kinds), 'salary');
  assert.equal(suggestCategory('משהו לא מוכר', 'expense', learned, kinds), 'other');
});

test('import into an account: skips what was imported before; undo removes the batch', async () => {
  const store = createStore(memoryBackend());
  await store.init();
  const table = parseCsv(BANK_CSV);
  const h = findHeaderRow(table);
  const ok = buildRows(table, h, guessMapping(table[h]) as Mapping).filter((r) => r.status === 'ok');
  const hashes = rowHashes('acc:checking', ok);
  const items = ok.map((r, i) => ({ txDate: r.txDate!, description: r.description, amountMinor: r.amountMinor!, categoryId: r.amountMinor! > 0 ? 'salary' : 'groceries', hash: hashes[i] }));
  const first = await store.importTransactions(items, { accountId: 'checking' }, 'bank.csv', 'עו״ש');
  assert.deepEqual([first.added, first.duplicates], [4, 0]);
  const txs = await store.transactions();
  assert.equal(txs.filter((t) => t.type === 'income').length, 1);
  assert.ok(txs.every((t) => t.importBatchId === first.batchId));
  const again = await store.importTransactions(items, { accountId: 'checking' }, 'bank.csv', 'עו״ש');
  assert.deepEqual([again.added, again.duplicates], [0, 4]);
  assert.equal(await store.undoImport(first.batchId), 4);
  assert.equal((await store.transactions()).length, 0);
  // After undo, the same file can be imported again
  assert.equal((await store.importTransactions(items, { accountId: 'checking' }, 'bank.csv', 'עו״ש')).added, 4);
});

test('import into a card: purchases charged on the billing day, positives are refunds', async () => {
  const store = createStore(memoryBackend());
  await store.init();
  const card = await store.addCard({ name: 'ויזה', limitMinor: 0, billingDay: 10, accountId: 'checking' });
  const res = await store.importTransactions([
    { txDate: '2026-12-02', description: 'ארומה', amountMinor: -4100, categoryId: 'dining', hash: 'h1' },
    { txDate: '2026-12-05', chargeDate: '2027-01-02', description: 'זיכוי', amountMinor: 5000, categoryId: 'salary', hash: 'h2' },
  ], { cardId: card.id }, 'card.xls', 'ויזה');
  assert.equal(res.added, 2);
  const txs = await store.transactions();
  const a = txs.find((t) => t.description === 'ארומה')!, r = txs.find((t) => t.description === 'זיכוי')!;
  assert.deepEqual([a.type, a.chargeDate, a.accountId, a.cardId], ['expense', '2026-12-10', 'checking', card.id]);
  assert.deepEqual([r.type, r.chargeDate, r.categoryId], ['refund', '2027-01-02', 'other']); // income category is not valid for a refund
});
