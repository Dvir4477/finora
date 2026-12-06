/**
 * Money primitives.
 *
 * Every amount in FINORA is an integer count of the currency's minor unit
 * (agorot, cents, fils...). Floating-point numbers never hold money.
 * Formula: value = minor / 10^exponent, where exponent comes from ISO 4217.
 */

export type Minor = number;
export type CurrencyCode = string; // ISO 4217, e.g. "ILS"

const EXPONENT_OVERRIDES: Record<string, number> = {
  ILS: 2, USD: 2, EUR: 2, GBP: 2, JPY: 0, KRW: 0, BHD: 3, KWD: 3, JOD: 3, OMR: 3, TND: 3,
};

/** Number of decimal digits in the currency's minor unit (ILS 2, JPY 0, BHD 3). */
export function currencyExponent(currency: CurrencyCode): number {
  const code = currency.toUpperCase();
  if (code in EXPONENT_OVERRIDES) return EXPONENT_OVERRIDES[code];
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  } catch {
    throw new RangeError(`Unknown currency: ${currency}`);
  }
}

/** Throws unless n is a safe integer: the guard every engine function relies on. */
export function assertMinor(n: number, label = 'amount'): Minor {
  if (!Number.isSafeInteger(n)) throw new RangeError(`${label} must be a safe integer of minor units, got ${n}`);
  return n;
}

/**
 * Parse a decimal string exactly ("1,250.90" → 125090 for ILS).
 * Rejects more decimals than the currency has, instead of silently rounding.
 */
export function toMinor(input: string, currency: CurrencyCode): Minor {
  const exp = currencyExponent(currency);
  const s = input.trim().replace(/[,\s ']/g, '');
  const m = /^([+-])?(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new RangeError(`Not a number: "${input}"`);
  const [, sign, whole, frac = ''] = m;
  if (frac.length > exp) throw new RangeError(`"${input}" has more than ${exp} decimals for ${currency}`);
  const digits = whole + frac.padEnd(exp, '0');
  const value = Number(digits);
  assertMinor(value);
  return sign === '-' ? -value : value;
}

/** Exact decimal string for a minor amount (125090, ILS → "1250.90"). */
export function fromMinor(minor: Minor, currency: CurrencyCode): string {
  assertMinor(minor);
  const exp = currencyExponent(currency);
  const neg = minor < 0;
  const abs = String(Math.abs(minor)).padStart(exp + 1, '0');
  const whole = exp === 0 ? abs : abs.slice(0, -exp);
  const frac = exp === 0 ? '' : '.' + abs.slice(-exp);
  return (neg ? '-' : '') + whole + frac;
}

/** Round half away from zero: 2.5 → 3, -2.5 → -3. The one rounding rule of the engine. */
export function roundHalfAwayFromZero(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}

/** Sum with an overflow guard. */
export function sumMinor(values: Iterable<Minor>): Minor {
  let total = 0;
  for (const v of values) total += v;
  return assertMinor(total, 'sum');
}

/**
 * Split a total into n parts that differ by at most one minor unit.
 * The remainder goes to the first parts: 1000.00 / 3 → 333.34, 333.33, 333.33.
 * The parts always add back up to the total exactly.
 */
export function allocateEven(total: Minor, n: number): Minor[] {
  assertMinor(total, 'total');
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / n);
  const rem = abs - base * n;
  return Array.from({ length: n }, (_, i) => sign * (base + (i < rem ? 1 : 0)));
}

/**
 * Convert between currencies with a user-entered rate.
 * The rate is a decimal string ("3.6512"); the math is done in BigInt, so it is exact
 * until the single final rounding to the target's minor unit.
 */
export function convert(amount: Minor, from: CurrencyCode, to: CurrencyCode, rate: string): Minor {
  assertMinor(amount);
  const rm = /^(\d+)(?:\.(\d+))?$/.exec(rate.trim());
  if (!rm) throw new RangeError(`Invalid rate "${rate}"`);
  const rateDigits = BigInt(rm[1] + (rm[2] ?? ''));
  const rateScale = 10n ** BigInt((rm[2] ?? '').length);
  const shift = currencyExponent(to) - currencyExponent(from);
  let num = BigInt(amount) * rateDigits;
  let den = rateScale;
  if (shift >= 0) num *= 10n ** BigInt(shift); else den *= 10n ** BigInt(-shift);
  const neg = num < 0n;
  const absNum = neg ? -num : num;
  let q = absNum / den;
  if ((absNum % den) * 2n >= den) q += 1n; // half away from zero
  const result = Number(neg ? -q : q);
  return assertMinor(result, 'converted amount');
}

/** Display formatting only. Never parse the output back. */
export function formatMoney(minor: Minor, currency: CurrencyCode, locale: string, opts: { hide?: boolean } = {}): string {
  if (opts.hide) return '•••••';
  const exp = currencyExponent(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: exp, maximumFractionDigits: exp })
    .format(Number(fromMinor(minor, currency)));
}
