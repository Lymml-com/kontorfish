import {
  CurrencyDisplay,
  CurrencyPosition,
  exampleAmount,
  formatMoney,
  formatUnsigned,
  MoneyFormat,
  NumberFormat,
  parseMoney,
  parseUnsigned,
  totalPerCurrency,
} from './money';

/** With no-break spaces replaced, so that the expectations are readable. */
const readable = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('formatMoney', () => {
  const format = (
    amount: number | bigint,
    currency: string,
    moneyFormat: MoneyFormat,
  ) => readable(formatMoney({ amount, currency }, moneyFormat));

  it.each<[NumberFormat, CurrencyPosition, CurrencyDisplay, string, string]>([
    ['pointComma', 'before', 'symbol', '€ 1.234,56', '-€ 1.234,56'],
    ['pointComma', 'before', 'code', 'EUR 1.234,56', '-EUR 1.234,56'],
    ['pointComma', 'after', 'symbol', '1.234,56 €', '-1.234,56 €'],
    ['pointComma', 'after', 'code', '1.234,56 EUR', '-1.234,56 EUR'],
    ['commaPoint', 'before', 'symbol', '€ 1,234.56', '-€ 1,234.56'],
    ['commaPoint', 'before', 'code', 'EUR 1,234.56', '-EUR 1,234.56'],
    ['commaPoint', 'after', 'symbol', '1,234.56 €', '-1,234.56 €'],
    ['commaPoint', 'after', 'code', '1,234.56 EUR', '-1,234.56 EUR'],
    ['spaceComma', 'before', 'symbol', '€ 1 234,56', '-€ 1 234,56'],
    ['spaceComma', 'before', 'code', 'EUR 1 234,56', '-EUR 1 234,56'],
    ['spaceComma', 'after', 'symbol', '1 234,56 €', '-1 234,56 €'],
    ['spaceComma', 'after', 'code', '1 234,56 EUR', '-1 234,56 EUR'],
    ['apostrophePoint', 'before', 'symbol', "€ 1'234.56", "-€ 1'234.56"],
    ['apostrophePoint', 'before', 'code', "EUR 1'234.56", "-EUR 1'234.56"],
    ['apostrophePoint', 'after', 'symbol', "1'234.56 €", "-1'234.56 €"],
    ['apostrophePoint', 'after', 'code', "1'234.56 EUR", "-1'234.56 EUR"],
  ])(
    'in %s with the currency %s the amount as a %s, shows %s and %s',
    (numbers, currencyPosition, currencyDisplay, positive, negative) => {
      const moneyFormat = { numbers, currencyPosition, currencyDisplay };

      expect(format(123456, 'EUR', moneyFormat)).toBe(positive);
      expect(format(-123456, 'EUR', moneyFormat)).toBe(negative);
    },
  );

  it.each<[number | bigint, string, NumberFormat, string]>([
    [123456, 'JPY', 'pointComma', '¥ 123.456'],
    [123456, 'JPY', 'commaPoint', '¥ 123,456'],
    [123456, 'JPY', 'spaceComma', '¥ 123 456'],
    [123456, 'JPY', 'apostrophePoint', "¥ 123'456"],
    // Has no symbol.
    [1234567, 'KWD', 'pointComma', 'KWD 1.234,567'],
    [1234567, 'KWD', 'commaPoint', 'KWD 1,234.567'],
    [1234567, 'KWD', 'spaceComma', 'KWD 1 234,567'],
    [1234567, 'KWD', 'apostrophePoint', "KWD 1'234.567"],
    [-5, 'EUR', 'commaPoint', '-€ 0.05'],
    [0, 'EUR', 'commaPoint', '€ 0.00'],
    [0, 'JPY', 'commaPoint', '¥ 0'],
    [99999, 'EUR', 'commaPoint', '€ 999.99'],
    // As a floating-point number, it would end in .92.
    [9007199254740993n, 'EUR', 'commaPoint', '€ 90,071,992,547,409.93'],
  ])(
    'shows %s minor units of %s in %s as %s',
    (amount, currency, numbers, text) => {
      expect(
        format(amount, currency, {
          numbers,
          currencyPosition: 'before',
          currencyDisplay: 'symbol',
        }),
      ).toBe(text);
    },
  );

  it.each<CurrencyPosition>(['before', 'after'])(
    'has no space at which a line can break, with the currency %s the amount',
    (currencyPosition) => {
      const text = formatMoney(
        { amount: 123456, currency: 'EUR' },
        { numbers: 'spaceComma', currencyPosition, currencyDisplay: 'code' },
      );

      expect(text).not.toContain(' ');
    },
  );
});

describe('exampleAmount', () => {
  it('is an amount that can be typed as it is', () => {
    const example = exampleAmount('EUR', 'spaceComma');

    expect(readable(example)).toBe('1 234,56');
    expect(parseMoney(example, 'EUR', 'spaceComma')).toEqual({
      amount: 123456,
    });
  });
});

describe('formatUnsigned', () => {
  it.each<[number, string, NumberFormat, string]>([
    [-123450, 'EUR', 'commaPoint', '1,234.50'],
    [5, 'EUR', 'pointComma', '0,05'],
    [-1234, 'JPY', 'apostrophePoint', "1'234"],
  ])(
    'shows %i in %s without sign and currency, so that it can be read again',
    (amount, currency, numbers, shown) => {
      expect(formatUnsigned({ amount, currency }, numbers)).toBe(shown);
      expect(parseMoney(shown, currency, numbers)).toEqual({
        amount: Math.abs(amount),
      });
    },
  );
});

describe('parseMoney', () => {
  it.each<[NumberFormat, string, string, number]>([
    ['pointComma', '1234,56', 'EUR', 123456],
    ['pointComma', '1.234,56', 'EUR', 123456],
    ['pointComma', '1.234', 'EUR', 123400],
    ['pointComma', '1.234.567,8', 'EUR', 123456780],
    ['pointComma', '1.234', 'JPY', 1234],
    ['pointComma', '1.234,567', 'KWD', 1234567],
    ['commaPoint', '1234.56', 'EUR', 123456],
    ['commaPoint', '1,234.56', 'EUR', 123456],
    ['commaPoint', '1,234', 'EUR', 123400],
    ['commaPoint', '1,234', 'JPY', 1234],
    ['commaPoint', '1,234.567', 'KWD', 1234567],
    ['spaceComma', '1234,56', 'EUR', 123456],
    ['spaceComma', '1 234,56', 'EUR', 123456],
    ['spaceComma', '1\u00a0234,56', 'EUR', 123456],
    ['spaceComma', '1\u202f234,56', 'EUR', 123456],
    ['spaceComma', '1 234', 'JPY', 1234],
    ['spaceComma', '1 234,567', 'KWD', 1234567],
    ['apostrophePoint', '1234.56', 'EUR', 123456],
    ['apostrophePoint', "1'234.56", 'EUR', 123456],
    ['apostrophePoint', '1\u2019234.56', 'EUR', 123456],
    ['apostrophePoint', "1'234", 'JPY', 1234],
    ['apostrophePoint', "1'234.567", 'KWD', 1234567],
    ['commaPoint', '0.29', 'EUR', 29],
    ['commaPoint', '1.5', 'EUR', 150],
    ['commaPoint', ' 12 ', 'EUR', 1200],
    ['commaPoint', '-12.3', 'EUR', -1230],
    ['commaPoint', '-1,234.5', 'KWD', -1234500],
    ['commaPoint', '\u2212.05', 'EUR', -5],
    ['commaPoint', '-0.00', 'EUR', 0],
    ['commaPoint', '0012', 'EUR', 1200],
    ['commaPoint', '90071992547409.91', 'EUR', Number.MAX_SAFE_INTEGER],
  ])('in %s reads %j in %s as %d minor units', (f, input, currency, amount) => {
    expect(parseMoney(input, currency, f)).toEqual({ amount });
  });

  it.each(['', '  '])('reads %j as no amount', (input) => {
    expect(parseMoney(input, 'EUR', 'spaceComma')).toEqual({ amount: null });
  });

  it.each<[NumberFormat, string, string, string]>([
    ['pointComma', '12.50', 'EUR', 'invalid'],
    ['pointComma', '1,234.56', 'EUR', 'invalid'],
    ['pointComma', '1 234,56', 'EUR', 'invalid'],
    ['pointComma', "1'234,56", 'EUR', 'invalid'],
    ['commaPoint', '12,50', 'EUR', 'invalid'],
    ['commaPoint', '1.234,56', 'EUR', 'invalid'],
    ['spaceComma', '1.234,56', 'EUR', 'invalid'],
    ['spaceComma', '12 50', 'EUR', 'invalid'],
    ['apostrophePoint', '1,234.56', 'EUR', 'invalid'],
    ['apostrophePoint', "12'50", 'EUR', 'invalid'],
    // Separators in the wrong place.
    ['commaPoint', '1234,567', 'EUR', 'invalid'],
    ['commaPoint', '1,2345', 'EUR', 'invalid'],
    ['commaPoint', '1,,234', 'EUR', 'invalid'],
    ['commaPoint', ',234', 'EUR', 'invalid'],
    ['commaPoint', '1,234567', 'EUR', 'invalid'],
    ['commaPoint', '1.234,567', 'KWD', 'invalid'],
    // Decimal places meant for another format, not thousands.
    ['pointComma', '0.234', 'KWD', 'invalid'],
    ['commaPoint', '1.', 'EUR', 'invalid'],
    ['commaPoint', '.', 'EUR', 'invalid'],
    ['commaPoint', '-', 'EUR', 'invalid'],
    ['commaPoint', '1e3', 'EUR', 'invalid'],
    ['commaPoint', '12 €', 'EUR', 'invalid'],
    ['pointComma', '1,234', 'EUR', 'tooManyDecimals'],
    ['commaPoint', '1.500', 'EUR', 'tooManyDecimals'],
    ['commaPoint', '0.1', 'JPY', 'tooManyDecimals'],
    ['commaPoint', '0.1234', 'KWD', 'tooManyDecimals'],
    ['commaPoint', '90,071,992,547,409.92', 'EUR', 'tooLarge'],
    ['commaPoint', '-90071992547409.92', 'EUR', 'tooLarge'],
  ])('in %s rejects %j in %s as %s', (f, input, currency, error) => {
    expect(parseMoney(input, currency, f)).toEqual({ error });
  });
});

describe('parseUnsigned', () => {
  it.each([
    ['12.30', { amount: 1230 }],
    ['-0.00', { amount: 0 }],
    ['', { amount: null }],
    ['-0.01', { error: 'negative' }],
    ['1.234', { error: 'tooManyDecimals' }],
  ])('reads %j as %j', (input, parsed) => {
    expect(parseUnsigned(input, 'EUR', 'commaPoint')).toEqual(parsed);
  });
});

describe('totalPerCurrency', () => {
  it('adds up each currency on its own, exactly', () => {
    expect(
      totalPerCurrency([
        { currency: 'EUR', amount: Number.MAX_SAFE_INTEGER },
        { currency: 'JPY', amount: -300 },
        { currency: 'EUR', amount: Number.MAX_SAFE_INTEGER },
        { currency: 'EUR', amount: -1 },
      ]),
    ).toEqual([
      { currency: 'EUR', amount: 18014398509481981n },
      { currency: 'JPY', amount: -300n },
    ]);
  });
});
