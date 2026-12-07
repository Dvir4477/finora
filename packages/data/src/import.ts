/**
 * Reading bank and card files, with no dependencies.
 *
 * Banks and card issuers do not share one format (spec §19), so nothing here assumes one:
 *  - CSV with any of , ; tab | as the separator, in UTF-8 or Windows-1255 (older Israeli exports)
 *  - XLSX (read with the browser's own unzip)
 *  - "Excel" files that are really HTML tables (common in Israeli bank exports)
 * The header row and the columns are guessed, and the user confirms or changes the guess.
 */
import { makeDate, parseDate, toMinor, type ISODate, type Minor } from '@finora/engine';

export type Table = string[][];

// ---------- decoding ----------

/** UTF-8 when valid (BOM removed), otherwise Windows-1255. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1255').decode(bytes);
  }
}

// ---------- CSV ----------

export function parseCsv(text: string): Table {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n');
  const delim = [',', ';', '\t', '|'].map((d) => ({ d, n: countOutsideQuotes(sample, d) })).sort((a, b) => b.n - a.n)[0].d;
  const rows: Table = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

function countOutsideQuotes(s: string, d: string) {
  let n = 0, q = false;
  for (const ch of s) { if (ch === '"') q = !q; else if (!q && ch === d) n++; }
  return n;
}

// ---------- HTML tables ("xls" exports) ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m);

export function parseHtmlTable(html: string): Table {
  const rows: Table = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) =>
      decodeEntities(m[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim());
    if (cells.some((c) => c !== '')) rows.push(cells);
  }
  return rows;
}

// ---------- XLSX ----------

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Minimal ZIP reader: the central directory gives each file's name, method and offset. */
async function unzip(bytes: Uint8Array): Promise<Map<string, () => Promise<Uint8Array>>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map<string, () => Promise<Uint8Array>>();
  const utf8 = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip directory');
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    files.set(name, async () => {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new Error(`unsupported zip method ${method}`);
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const colIndex = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** First worksheet of an .xlsx file, as text cells. Dates stay as Excel serial numbers (handled by parseFlexibleDate). */
export async function readXlsx(bytes: Uint8Array): Promise<Table> {
  const files = await unzip(bytes);
  const text = async (name: string) => { const f = files.get(name); return f ? new TextDecoder().decode(await f()) : null; };
  const shared = [...((await text('xl/sharedStrings.xml')) ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => decodeEntities([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const sheetName = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)![0]) - parseInt(b.match(/\d+/)![0]))[0];
  if (!sheetName) throw new Error('no worksheet');
  const sheet = (await text(sheetName))!;
  const rows: Table = [];
  for (const rm of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /t="(\w+)"/.exec(attrs)?.[1];
      const body = cm[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
      const value = type === 's' ? shared[Number(v)] ?? ''
        : type === 'inlineStr' ? decodeEntities([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''))
        : decodeEntities(v);
      row[ref ? colIndex(ref) : row.length] = value.trim();
    }
    const full = Array.from(row, (c) => c ?? '');
    if (full.some((c) => c !== '')) rows.push(full);
  }
  return rows;
}

/** Read any supported file into rows of text cells. */
export async function readTable(fileName: string, bytes: Uint8Array): Promise<Table> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  if (isZip) return readXlsx(bytes);
  const text = decodeText(bytes);
  if (/^\s*</.test(text) && /<table/i.test(text)) return parseHtmlTable(text);
  if (/\.xls$/i.test(fileName) && !/<table/i.test(text)) throw new Error('old binary .xls is not supported; save as .xlsx or .csv');
  return parseCsv(text);
}

// ---------- values ----------

/**
 * Dates as banks write them: 31/12/2026, 31/12/26, 31.12.2026, 31-12-2026, 2026-12-31,
 * or an Excel serial number (days since 30 Dec 1899). Day-first, as in Israel and most of the world.
 */
export function parseFlexibleDate(raw: string, monthFirst = false): ISODate | null {
  const s = raw.trim().replace(/\s.*$/, ''); // drop a time part
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 20000 || serial > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
    return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  let y: number, m: number, d: number;
  let r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else {
    r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
    if (!r) return null;
    [d, m] = monthFirst ? [+r[2], +r[1]] : [+r[1], +r[2]];
    y = r[3].length === 2 ? 2000 + +r[3] : +r[3];
  }
  try { const iso = makeDate(y, m, d); parseDate(iso); return iso; } catch { return null; }
}

/**
 * Amounts as banks write them: "1,250.90", "₪ 1,250.90", "-1250.9", "1250.90-", "(1,250.90)".
 * Returns signed minor units, or null when the cell is empty or not a number.
 */
export function parseFlexibleAmount(raw: string, currency = 'ILS'): Minor | null {
  let s = raw.replace(/[\s ‎‏₪$€£]|ILS|NIS|ש"ח|ש״ח/g, '');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (s.startsWith('+')) s = s.slice(1);
  // European style only when unambiguous: 1.250,90 or 1.250.000 (a lone "12.345" is a decimal, as written in Israel).
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s) || /^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  try { const v = toMinor(`${w}.${f.slice(0, 2).padEnd(2, '0')}`, currency); return neg ? -v : v; } catch { return null; }
}

// ---------- columns ----------

export interface Mapping { date: number; chargeDate?: number; description: number; amount?: number; debit?: number; credit?: number }

const HEADERS: Record<keyof Mapping, RegExp> = {
  chargeDate: /תאריך\s*חיוב|מועד\s*חיוב|charge\s*date|billing\s*date|posting\s*date|value\s*date|תאריך\s*ערך/i,
  date: /תאריך|date/i,
  description: /תיאור|שם\s*בית\s*(ה)?עסק|בית\s*עסק|פרטים|הפעולה|תאור|description|merchant|details|payee|narrative/i,
  debit: /חובה|חיוב(?!\s*בש)|debit|withdrawal|money\s*out/i,
  credit: /זכות|credit|deposit|money\s*in/i,
  amount: /סכום|amount|sum/i,
};

/** Index of the header row: the first row that names a date and an amount (or debit/credit) column. */
export function findHeaderRow(table: Table): number {
  for (let i = 0; i < Math.min(table.length, 30); i++) {
    const row = table[i];
    if (row.some((c) => HEADERS.date.test(c)) && row.some((c) => HEADERS.amount.test(c) || HEADERS.debit.test(c) || HEADERS.credit.test(c))) return i;
  }
  return 0;
}

export function guessMapping(header: readonly string[]): Partial<Mapping> {
  const out: Partial<Mapping> = {};
  const used = new Set<number>();
  const take = (key: keyof Mapping, test: (c: string) => boolean) => {
    if (out[key] !== undefined) return; // an earlier, more specific match wins
    const i = header.findIndex((c, idx) => !used.has(idx) && test(c));
    if (i >= 0) { out[key] = i; used.add(i); }
  };
  take('chargeDate', (c) => HEADERS.chargeDate.test(c));
  // Prefer the transaction/purchase date column over other dates.
  take('date', (c) => /עסקה|רכישה|ביצוע|transaction|purchase/i.test(c) && HEADERS.date.test(c));
  take('date', (c) => HEADERS.date.test(c));
  take('description', (c) => HEADERS.description.test(c));
  take('debit', (c) => HEADERS.debit.test(c) && !HEADERS.amount.test(c));
  take('credit', (c) => HEADERS.credit.test(c) && !HEADERS.amount.test(c));
  // Card statements often have "transaction amount" and "charge amount": the charge amount is what the bank pays.
  take('amount', (c) => /סכום\s*(ה)?חיוב|charge\s*amount|billed/i.test(c));
  take('amount', (c) => HEADERS.amount.test(c));
  if (out.amount !== undefined) { delete out.debit; delete out.credit; }
  return out;
}

export interface ParsedRow {
  line: number;
  txDate?: ISODate;
  chargeDate?: ISODate;
  description: string;
  /** Signed: negative = money out. */
  amountMinor?: Minor;
  status: 'ok' | 'error' | 'skipped';
  error?: 'date' | 'amount';
}

/**
 * Turn rows into transactions. `invert` flips the sign of a single amount column:
 * card statements list purchases as positive numbers, so for a card the default is to invert.
 */
export function buildRows(table: Table, headerRow: number, map: Mapping, opts: { invert?: boolean; monthFirst?: boolean } = {}): ParsedRow[] {
  const out: ParsedRow[] = [];
  for (let i = headerRow + 1; i < table.length; i++) {
    const r = table[i];
    const cell = (idx?: number) => (idx === undefined ? '' : (r[idx] ?? '').trim());
    const description = cell(map.description);
    const txDate = parseFlexibleDate(cell(map.date), opts.monthFirst) ?? undefined;
    const chargeDate = map.chargeDate !== undefined ? parseFlexibleDate(cell(map.chargeDate), opts.monthFirst) ?? undefined : undefined;
    let amount: Minor | null = null;
    if (map.amount !== undefined) {
      amount = parseFlexibleAmount(cell(map.amount));
      if (amount !== null && opts.invert) amount = -amount;
    } else {
      const debit = parseFlexibleAmount(cell(map.debit)), credit = parseFlexibleAmount(cell(map.credit));
      if (debit !== null || credit !== null) amount = (credit ? Math.abs(credit) : 0) - (debit ? Math.abs(debit) : 0);
    }
    // Totals, blank and footer lines have no date: skip them quietly.
    if (!txDate && (amount === null || /סה"?כ|סה״כ|total|יתרה/i.test(r.join(' ')) || !description)) {
      out.push({ line: i + 1, description, status: 'skipped' });
      continue;
    }
    if (!txDate) { out.push({ line: i + 1, description, amountMinor: amount ?? undefined, status: 'error', error: 'date' }); continue; }
    if (amount === null) { out.push({ line: i + 1, txDate, description, status: 'error', error: 'amount' }); continue; }
    out.push({ line: i + 1, txDate, chargeDate, description, amountMinor: amount, status: amount === 0 ? 'skipped' : 'ok' });
  }
  return out;
}

// ---------- duplicates & categories ----------

const normalize = (s: string) => s.toLowerCase().replace(/[\s‎‏"'״׳.,\-_/\\*#]+/g, ' ').trim();

function fnv1a(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/**
 * A stable fingerprint per row. The nth identical row in a file gets its own hash
 * (two coffees of the same price on the same day are two purchases), and importing
 * the same file again yields the same hashes, so nothing is added twice.
 */
export function rowHashes(targetKey: string, rows: readonly ParsedRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${targetKey}|${r.txDate}|${r.amountMinor}|${normalize(r.description)}`;
    const nth = seen.get(base) ?? 0;
    seen.set(base, nth + 1);
    return `imp:${fnv1a(base)}:${fnv1a(base + '#' + nth)}`;
  });
}

const RULES: [string, RegExp][] = [
  ['groceries', /שופרסל|רמי לוי|ויקטורי|יוחננוף|מגה בעיר|טיב טעם|אושר עד|יינות ביתן|חצי חינם|סופר|מכולת|am ?pm|carrefour|קרפור|groc/i],
  ['dining', /מסעד|קפה|ארומה|מקדונלד|בורגר|פיצ|סושי|וולט|wolt|תן ביס|10bis|cibus|סיבוס|restaurant|cafe|coffee/i],
  ['transport', /פז|סונול|דלק|דור אלון|ten |רב.?קו|רכבת|אגד|דן |מונית|gett|uber|חני|פנגו|pango|cellopark|סלופארק|כביש 6|fuel/i],
  ['home', /חברת החשמל|חשמל|תאגיד מים|מי |ארנונה|עירית|עיריית|גז|בזק|הוט|hot |פרטנר|סלקום|yes |ועד בית|שכירות|rent/i],
  ['health', /מכבי|כללית|מאוחדת|לאומית|סופר.?פארם|super.?pharm|בית מרקחת|פארם|רופא|מרפאה|pharm|dental|שיניים/i],
  ['leisure', /נטפליקס|netflix|spotify|ספוטיפיי|סינמה|yes planet|קולנוע|הופע|כרטיסים|steam|playstation|disney/i],
  ['shopping', /amazon|אמזון|aliexpress|עלי ?אקספרס|shein|שיין|ikea|איקאה|זארה|zara|h&m|קסטרו|fox|next/i],
  ['salary', /משכורת|שכר|salary|payroll/i],
];

/**
 * Category for an imported row: first what the user chose before for the same description
 * (learned from existing transactions), then keyword rules, then "other".
 */
export function suggestCategory(description: string, kind: 'income' | 'expense', learned: ReadonlyMap<string, string>, kinds: ReadonlyMap<string, 'income' | 'expense'>): string {
  const key = normalize(description);
  const prev = learned.get(key);
  if (prev && kinds.get(prev) === kind) return prev;
  for (const [cat, re] of RULES) if (re.test(description) && kinds.get(cat) === kind) return cat;
  return kind === 'expense' ? 'other' : 'otherIncome';
}

/** description → the category the user used most recently for it. */
export function learnCategories(txs: readonly { description?: string; categoryId?: string; createdAt: string }[]): Map<string, string> {
  const m = new Map<string, { cat: string; at: string }>();
  for (const t of txs) {
    if (!t.description || !t.categoryId) continue;
    const k = normalize(t.description);
    const cur = m.get(k);
    if (!cur || cur.at < t.createdAt) m.set(k, { cat: t.categoryId, at: t.createdAt });
  }
  return new Map([...m].map(([k, v]) => [k, v.cat]));
}
