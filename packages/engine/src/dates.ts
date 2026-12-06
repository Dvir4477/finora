/**
 * Calendar dates without time zones.
 *
 * A financial date is a plain "YYYY-MM-DD" string. It never passes through a
 * local-time Date object, so a transaction cannot move a day when the user
 * travels or when daylight saving time changes.
 */

export type ISODate = string;

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export function parseDate(d: ISODate): { y: number; m: number; day: number } {
  const r = RE.exec(d);
  if (!r) throw new RangeError(`Invalid date "${d}", expected YYYY-MM-DD`);
  const y = +r[1], m = +r[2], day = +r[3];
  if (m < 1 || m > 12 || day < 1 || day > daysInMonth(y, m)) throw new RangeError(`Invalid date "${d}"`);
  return { y, m, day };
}

export function makeDate(y: number, m: number, day: number): ISODate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Days since 1970-01-01, computed in UTC so no local offset is involved. */
export function toDayNumber(d: ISODate): number {
  const { y, m, day } = parseDate(d);
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000);
}

export function fromDayNumber(n: number): ISODate {
  const dt = new Date(n * 86_400_000);
  return makeDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromDayNumber(toDayNumber(d) + n);
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

/**
 * Add months, keeping the anchor day where the month allows it.
 * 2027-01-31 + 1 month = 2027-02-28; 2028-01-31 + 1 month = 2028-02-29.
 * Pass the original anchor day to avoid drift across many steps
 * (Jan 31 → Feb 28 → Mar 31, not Mar 28).
 */
export function addMonths(d: ISODate, n: number, anchorDay?: number): ISODate {
  const { y, m, day } = parseDate(d);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = idx - ny * 12 + 1;
  const want = anchorDay ?? day;
  return makeDate(ny, nm, Math.min(want, daysInMonth(ny, nm)));
}

export function compareDates(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0; // ISO strings sort chronologically
}

export function inRange(d: ISODate, from: ISODate, to: ISODate): boolean {
  return d >= from && d <= to;
}

/**
 * The budget period that contains a date, for a period that starts on day S of the month
 * (for users paid on the 10th, S = 10: the period runs 10 Dec – 9 Jan).
 * S is limited to 1–28 so every month has the start day.
 */
export function budgetPeriod(d: ISODate, startDay = 1): { start: ISODate; end: ISODate } {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 28) throw new RangeError('startDay must be 1–28');
  const { y, m, day } = parseDate(d);
  const start = day >= startDay ? makeDate(y, m, startDay) : addMonths(makeDate(y, m, startDay), -1);
  const end = addDays(addMonths(start, 1), -1);
  return { start, end };
}

/**
 * Next payday strictly after today, for a salary paid on day P of the month (1–31, clamped to month end).
 * On payday itself the money has arrived, so the next one is a month later.
 */
export function nextPayday(today: ISODate, payDay: number): ISODate {
  if (!Number.isInteger(payDay) || payDay < 1 || payDay > 31) throw new RangeError('payDay must be 1–31');
  const { y, m } = parseDate(today);
  const thisMonth = makeDate(y, m, Math.min(payDay, daysInMonth(y, m)));
  return thisMonth > today ? thisMonth : addMonths(makeDate(y, m, 1), 1, payDay);
}
