/**
 * Credit-card installments (תשלומים).
 *
 * A purchase in installments is ONE plan record that is never counted in cash flow,
 * plus N charges that are counted, each on its own charge date.
 * Invariant: the charges always add up to the plan total, so nothing is counted twice
 * and nothing is lost.
 */
import { addMonths, parseDate, type ISODate } from './dates.ts';
import { allocateEven, assertMinor, sumMinor, type Minor } from './money.ts';

export interface InstallmentCharge {
  n: number; // 1-based
  chargeDate: ISODate;
  amountMinor: Minor;
}

export interface InstallmentPlanInput {
  totalMinor: Minor;
  count: number;
  purchaseDate: ISODate;
  firstChargeDate: ISODate;
  /** Optional unequal amounts; they must add up to totalMinor. */
  amounts?: Minor[];
}

export interface InstallmentPlan extends InstallmentPlanInput {
  charges: InstallmentCharge[];
}

export function buildInstallmentPlan(input: InstallmentPlanInput): InstallmentPlan {
  const { totalMinor, count, purchaseDate, firstChargeDate, amounts } = input;
  assertMinor(totalMinor, 'totalMinor');
  if (totalMinor <= 0) throw new RangeError('totalMinor must be positive');
  if (firstChargeDate < purchaseDate) throw new RangeError('firstChargeDate cannot be before purchaseDate');
  let parts: Minor[];
  if (amounts) {
    if (amounts.length !== count) throw new RangeError('amounts.length must equal count');
    amounts.forEach((a) => { assertMinor(a); if (a < 0) throw new RangeError('installment amounts cannot be negative'); });
    if (sumMinor(amounts) !== totalMinor) throw new RangeError('installment amounts must add up to the total');
    parts = amounts;
  } else {
    parts = allocateEven(totalMinor, count);
  }
  const anchor = parseDate(firstChargeDate).day;
  const charges = parts.map((amountMinor, i) => ({ n: i + 1, chargeDate: addMonths(firstChargeDate, i, anchor), amountMinor }));
  return { ...input, charges };
}

/** Charges still to come after a date: the card liability counted once in net worth. */
export function remainingLiability(plan: InstallmentPlan, asOf: ISODate): Minor {
  return sumMinor(plan.charges.filter((c) => c.chargeDate > asOf).map((c) => c.amountMinor));
}

/**
 * Partial refund: lowers the charges that have not been billed yet, starting from the last one.
 * A refund larger than what remains returns the excess as a credit to apply on the card.
 */
export function applyPartialRefund(plan: InstallmentPlan, refundMinor: Minor, asOf: ISODate): { plan: InstallmentPlan; creditMinor: Minor } {
  assertMinor(refundMinor, 'refundMinor');
  if (refundMinor <= 0) throw new RangeError('refund must be positive');
  let left = refundMinor;
  const charges = plan.charges.map((c) => ({ ...c }));
  for (let i = charges.length - 1; i >= 0 && left > 0; i--) {
    if (charges[i].chargeDate <= asOf) break;
    const take = Math.min(left, charges[i].amountMinor);
    charges[i].amountMinor -= take;
    left -= take;
  }
  const totalMinor = sumMinor(charges.map((c) => c.amountMinor));
  return { plan: { ...plan, totalMinor, charges }, creditMinor: left };
}

/** Cancellation: future charges are dropped; charges already billed stay as history. */
export function cancelPlan(plan: InstallmentPlan, asOf: ISODate): InstallmentPlan {
  const charges = plan.charges.filter((c) => c.chargeDate <= asOf);
  return { ...plan, charges, totalMinor: sumMinor(charges.map((c) => c.amountMinor)) };
}
