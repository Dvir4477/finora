import { makeDate, type ISODate } from '@finora/engine';

/** Today in the user's own time zone, as YYYY-MM-DD. */
export function todayLocal(): ISODate {
  const d = new Date();
  return makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
