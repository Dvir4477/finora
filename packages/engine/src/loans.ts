/**
 * Loan schedules (לוח סילוקין).
 *
 * Rates are annual percentages as decimal strings ("6", "4.35").
 * Interest per period is computed in floating point and rounded to a minor unit
 * every period; the last payment settles the remaining balance exactly, so the
 * principal paid always equals the loan amount to the agora.
 * CPI-linked and variable-rate loans need data the app does not have: they are
 * not modelled here and must be labelled as estimates by the caller.
 */
import { addMonths, parseDate, type ISODate } from './dates.ts';
import { allocateEven, assertMinor, roundHalfAwayFromZero, type Minor } from './money.ts';

export type LoanMethod = 'spitzer' | 'equalPrincipal';

export interface LoanInput {
  principalMinor: Minor;
  annualRatePct: string;
  months: number;
  firstPaymentDate: ISODate;
  method: LoanMethod;
}

export interface LoanRow {
  n: number;
  date: ISODate;
  paymentMinor: Minor;
  interestMinor: Minor;
  principalMinor: Minor;
  balanceMinor: Minor;
}

function monthlyRate(pct: string): number {
  if (!/^\d+(\.\d+)?$/.test(pct.trim())) throw new RangeError(`Invalid rate "${pct}"`);
  return Number(pct) / 100 / 12;
}

/** Spitzer (annuity) payment: PMT = P · r / (1 − (1 + r)^−n). */
export function spitzerPayment(principalMinor: Minor, annualRatePct: string, months: number): Minor {
  assertMinor(principalMinor);
  const r = monthlyRate(annualRatePct);
  if (r === 0) return Math.ceil(principalMinor / months);
  return roundHalfAwayFromZero((principalMinor * r) / (1 - Math.pow(1 + r, -months)));
}

export function loanSchedule(input: LoanInput): LoanRow[] {
  const { principalMinor, annualRatePct, months, firstPaymentDate, method } = input;
  assertMinor(principalMinor);
  if (principalMinor <= 0 || !Number.isInteger(months) || months < 1) throw new RangeError('invalid loan');
  const r = monthlyRate(annualRatePct);
  const anchor = parseDate(firstPaymentDate).day;
  const pmt = method === 'spitzer' ? spitzerPayment(principalMinor, annualRatePct, months) : 0;
  const equalParts = method === 'equalPrincipal' ? allocateEven(principalMinor, months) : [];
  const rows: LoanRow[] = [];
  let balance = principalMinor;
  for (let i = 0; i < months && balance > 0; i++) {
    const interest = roundHalfAwayFromZero(balance * r);
    let principal = method === 'spitzer' ? pmt - interest : equalParts[i];
    if (i === months - 1 || principal > balance) principal = balance; // last row settles exactly
    balance -= principal;
    rows.push({ n: i + 1, date: addMonths(firstPaymentDate, i, anchor), paymentMinor: principal + interest, interestMinor: interest, principalMinor: principal, balanceMinor: balance });
  }
  return rows;
}

export function totalInterest(rows: readonly LoanRow[]): Minor {
  return rows.reduce((s, r) => s + r.interestMinor, 0);
}

/**
 * Early repayment simulation: pay `extraMinor` together with payment number `atN`
 * and keep the same monthly payment, so the term gets shorter.
 * Returns the new schedule and the interest saved. Changes no real data.
 */
export function simulateEarlyRepayment(input: LoanInput, atN: number, extraMinor: Minor): { rows: LoanRow[]; interestSavedMinor: Minor } {
  const base = loanSchedule(input);
  const at = base[atN - 1];
  if (!at) throw new RangeError('atN out of range');
  const r = monthlyRate(input.annualRatePct);
  const anchor = parseDate(input.firstPaymentDate).day;
  const rows = base.slice(0, atN).map((x) => ({ ...x }));
  let balance = Math.max(0, at.balanceMinor - extraMinor);
  rows[atN - 1].principalMinor += at.balanceMinor - balance;
  rows[atN - 1].paymentMinor += at.balanceMinor - balance;
  rows[atN - 1].balanceMinor = balance;
  const pmt = base[0].paymentMinor;
  for (let i = atN; balance > 0; i++) {
    const interest = roundHalfAwayFromZero(balance * r);
    const principal = Math.min(balance, (input.method === 'spitzer' ? pmt - interest : base[Math.min(i, base.length - 1)].principalMinor));
    balance -= principal;
    rows.push({ n: i + 1, date: addMonths(input.firstPaymentDate, i, anchor), paymentMinor: principal + interest, interestMinor: interest, principalMinor: principal, balanceMinor: balance });
  }
  return { rows, interestSavedMinor: totalInterest(base) - totalInterest(rows) };
}
