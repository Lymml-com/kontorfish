// Amounts are integers in the currency's minor unit, such as cents (ADR 0003). Nothing here calculates with
// floating-point numbers: BigInt and text stay exact.

/** An amount in the currency's minor unit, together with its currency. */
export interface Money {
  amount: number | bigint;
  /** ISO 4217 code. */
  currency: string;
}

/** The separators of each number format: `group` is shown, and any of `groups` is read. */
const separators = {
  pointComma: { group: '.', groups: '.', decimal: ',' },
  commaPoint: { group: ',', groups: ',', decimal: '.' },
  spaceComma: { group: '\u00a0', groups: ' \u00a0\u202f', decimal: ',' },
  apostrophePoint: { group: "'", groups: "'\u2019", decimal: '.' },
} as const;

/** How numbers are written, named by the separators of the thousands and of the decimal places. */
export type NumberFormat = keyof typeof separators;

export const numberFormats = Object.keys(separators) as NumberFormat[];

/** Where the currency stands, seen from the amount. */
export type CurrencyPosition = 'before' | 'after';

/** Whether a currency is shown as `€` or as `EUR`. */
export type CurrencyDisplay = 'symbol' | 'code';

/** How amounts are shown. Only `numbers` matters for reading them. */
export interface MoneyFormat {
  numbers: NumberFormat;
  currencyPosition: CurrencyPosition;
  currencyDisplay: CurrencyDisplay;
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

/** The sign always comes first, and no line can break between the amount and its currency. */
export function formatMoney(
  { amount, currency }: Money,
  { numbers, currencyPosition, currencyDisplay }: MoneyFormat,
): string {
  const minorUnits = BigInt(amount);
  const isNegative = minorUnits < 0n;
  const number = formatNumber(
    isNegative ? -minorUnits : minorUnits,
    decimalPlaces(currency),
    numbers,
  );
  const shown = currencyDisplay === 'code' ? currency : symbolOf(currency);
  const parts =
    currencyPosition === 'before' ? [shown, number] : [number, shown];
  return (isNegative ? '-' : '') + parts.join('\u00a0');
}

/** The currency's symbol, or its code if it has none. */
function symbolOf(currency: string): string {
  // Always in English, so that it depends on no Preference and is the same on the server and in the browser.
  const parts = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).formatToParts(0);
  return parts.find(({ type }) => type === 'currency')?.value ?? currency;
}

/** An amount without its currency and sign, as it can be typed, to show what the format looks like. */
export function exampleAmount(currency: string, numbers: NumberFormat): string {
  return formatUnsigned({ amount: 123456, currency }, numbers);
}

/** An amount without its currency and sign, as it can be typed, for a field to edit it in. */
export function formatUnsigned(
  { amount, currency }: Money,
  numbers: NumberFormat,
): string {
  const minorUnits = BigInt(amount);
  return formatNumber(
    minorUnits < 0n ? -minorUnits : minorUnits,
    decimalPlaces(currency),
    numbers,
  );
}

function formatNumber(
  minorUnits: bigint,
  places: number,
  numbers: NumberFormat,
): string {
  const { group, decimal } = separators[numbers];
  const digits = String(minorUnits).padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, group);
  return places === 0 ? grouped : grouped + decimal + digits.slice(-places);
}

/**
 * Reads an amount strictly in the number format, with or without its thousands separators. Anything else is rejected,
 * so that a misunderstanding never saves a wrong amount.
 */
export function parseMoney(
  input: string,
  currency: string,
  numbers: NumberFormat,
): ParsedMoney {
  const text = input.trim();
  if (text === '') return { amount: null };

  const { groups, decimal } = separators[numbers];
  // No zero before a thousands separator: in 0.234, the point can only be meant for decimal places.
  const match = new RegExp(
    `^([-\u2212]?)(\\d*|[1-9]\\d{0,2}(?:[${groups}]\\d{3})+)(?:[${decimal}](\\d+))?$`,
  ).exec(text);
  if (!match) return { error: 'invalid' };
  const [, sign, grouped, fraction = ''] = match;
  const whole = grouped.replace(/\D/g, '');
  if (whole + fraction === '') return { error: 'invalid' };

  const places = decimalPlaces(currency);
  if (fraction.length > places) return { error: 'tooManyDecimals' };

  const minorUnits = BigInt(whole + fraction.padEnd(places, '0'));
  // JSON numbers are exact only up to here. The API has a lower limit of its own.
  if (minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { error: 'tooLarge' };
  }
  return { amount: Number(sign ? -minorUnits : minorUnits) };
}

/** Like `ParsedMoney`, for an amount whose sign is chosen elsewhere. */
export type ParsedUnsigned = ParsedMoney | { error: 'negative' };

/** Like `parseMoney`, but rejects an amount below 0. */
export function parseUnsigned(
  input: string,
  currency: string,
  numbers: NumberFormat,
): ParsedUnsigned {
  const parsed = parseMoney(input, currency, numbers);
  const isNegative =
    'amount' in parsed && parsed.amount !== null && parsed.amount < 0;
  return isNegative ? { error: 'negative' } : parsed;
}

/** One total for each currency, in the order in which the currencies first appear. */
export function totalPerCurrency(amounts: readonly Money[]): Money[] {
  const totals = new Map<string, bigint>();
  for (const { amount, currency } of amounts) {
    totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(amount));
  }
  return [...totals].map(([currency, amount]) => ({ amount, currency }));
}
