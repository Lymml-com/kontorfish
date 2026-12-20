// Amounts are integers in the currency's minor unit, such as cents (ADR 0003). Nothing here calculates with
// floating-point numbers: BigInt and text stay exact.

/** An amount in the currency's minor unit, together with its currency. */
export interface Money {
  amount: number | bigint;
  /** ISO 4217 code. */
  currency: string;
}

/** An amount of `null` means that nothing was entered. */
export type ParsedMoney =
  | { amount: number | null }
  | { error: 'invalid' | 'tooManyDecimals' | 'tooLarge' };

/** How many decimal places the currency has, for example 2 for EUR and 0 for JPY. */
export function decimalPlaces(currency: string): number {
  const { maximumFractionDigits } = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return maximumFractionDigits ?? 0;
}

export function formatMoney(
  { amount, currency }: Money,
  language: string,
): string {
  const minorUnits = BigInt(amount);
  const sign = minorUnits < 0n ? '-' : '';
  const digits = String(minorUnits < 0n ? -minorUnits : minorUnits);
  // Intl reads text exactly, but not a number with this many digits.
  const value = `${sign}${digits}E-${decimalPlaces(currency)}`;
  return new Intl.NumberFormat(language, {
    style: 'currency',
    currency,
  }).format(value as Intl.StringNumericLiteral);
}

/**
 * Reads an amount with a point or a comma before the decimal places. Thousands separators are rejected, also when
 * 1,234 could be either, so that a misunderstanding never saves a wrong amount.
 */
export function parseMoney(
  input: string,
  currency: string,
  language: string,
): ParsedMoney {
  const text = input.trim();
  if (text === '') return { amount: null };

  const match = /^([-\u2212]?)(\d*)(?:([.,])(\d+))?$/.exec(text);
  if (!match) return { error: 'invalid' };
  const [, sign, whole, separator, fraction = ''] = match;
  if (whole + fraction === '') return { error: 'invalid' };

  const places = decimalPlaces(currency);
  if (fraction.length > places) return { error: 'tooManyDecimals' };
  if (fraction.length === 3 && separator !== decimalSeparator(language)) {
    return { error: 'invalid' };
  }

  const minorUnits = BigInt(whole + fraction.padEnd(places, '0'));
  // JSON numbers are exact only up to here. The API has a lower limit of its own.
  if (minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { error: 'tooLarge' };
  }
  return { amount: Number(sign ? -minorUnits : minorUnits) };
}

/** One total for each currency, in the order in which the currencies first appear. */
export function totalPerCurrency(amounts: readonly Money[]): Money[] {
  const totals = new Map<string, bigint>();
  for (const { amount, currency } of amounts) {
    totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(amount));
  }
  return [...totals].map(([currency, amount]) => ({ amount, currency }));
}

function decimalSeparator(language: string): string | undefined {
  // Latin digits, because parseMoney reads no others.
  return new Intl.NumberFormat(language, { numberingSystem: 'latn' })
    .formatToParts(0.5)
    .find(({ type }) => type === 'decimal')?.value;
}
