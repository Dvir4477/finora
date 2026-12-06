/**
 * Recurring transactions (salary, rent, subscriptions...).
 *
 * Every occurrence gets a deterministic id: `${ruleId}@${date}`.
 * Generating the same window twice, on two devices, or after a reload
 * yields the same ids, so occurrences are never duplicated and sync merges them.
 * Occurrence k is computed from the start date directly (start + k·step),
 * so a rule on the 31st never drifts to the 28th.
 */
import { addDays, addMonths, daysBetween, parseDate, type ISODate } from './dates.ts';

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'bimonthly' | 'quarterly' | 'yearly';

export interface RecurringRule {
  id: string;
  frequency: Frequency;
  /** Every N units (every 2 weeks: weekly + interval 2). Default 1. */
  interval?: number;
  startDate: ISODate;
  endDate?: ISODate;
}

const MONTHS: Partial<Record<Frequency, number>> = { monthly: 1, bimonthly: 2, quarterly: 3, yearly: 12 };
const DAYS: Partial<Record<Frequency, number>> = { daily: 1, weekly: 7 };

export function occurrenceId(ruleId: string, date: ISODate): string {
  return `${ruleId}@${date}`;
}

export function nthOccurrence(rule: RecurringRule, k: number): ISODate {
  const step = rule.interval ?? 1;
  if (!Number.isInteger(step) || step < 1) throw new RangeError('interval must be a positive integer');
  const months = MONTHS[rule.frequency];
  if (months) return addMonths(rule.startDate, k * months * step, parseDate(rule.startDate).day);
  return addDays(rule.startDate, k * (DAYS[rule.frequency] as number) * step);
}

/** All occurrence dates in [from, to], inclusive. */
export function occurrences(rule: RecurringRule, from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  let k = 0;
  // Jump close to `from` for day-based rules so long histories stay fast.
  const days = DAYS[rule.frequency];
  if (days && from > rule.startDate) k = Math.max(0, Math.floor(daysBetween(rule.startDate, from) / (days * (rule.interval ?? 1))) - 1);
  for (; ; k++) {
    const d = nthOccurrence(rule, k);
    if (d > last) break;
    if (d >= from) out.push(d);
    if (k > 100_000) throw new RangeError('too many occurrences');
  }
  return out;
}

/** Only the occurrences that do not exist yet. Running it twice adds nothing the second time. */
export function materialize(rule: RecurringRule, from: ISODate, to: ISODate, existingIds: ReadonlySet<string>): { id: string; date: ISODate }[] {
  return occurrences(rule, from, to)
    .map((date) => ({ id: occurrenceId(rule.id, date), date }))
    .filter((o) => !existingIds.has(o.id));
}
