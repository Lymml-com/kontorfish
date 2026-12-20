import {
  exampleAmount,
  formatMoney,
  NumberFormat,
  parseMoney,
  totalPerCurrency,
} from './money';

/** With no-break spaces replaced, so that the expectations are readable. */
const readable = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('formatMoney', () => {
  const format = (
    amount: number | bigint,
    currency: string,
    numbers: NumberFormat,
    language = 'en-US',
  ) => readable(formatMoney({ amount, currency }, { numbers, language }));

  it.each<[number | bigint, string, NumberFormat, string]>([
    [123456, 'EUR', 'pointComma', '€1.234,56'],
    [123456, 'EUR', 'commaPoint', '€1,234.56'],
    [123456, 'EUR', 'spaceComma', '€1 234,56'],
    [123456, 'EUR', 'apostrophePoint', "€1'234.56"],
    [123456, 'JPY', 'pointComma', '¥123.456'],
    [123456, 'JPY', 'commaPoint', '¥123,456'],
    [123456, 'JPY', 'spaceComma', '¥123 456'],
    [123456, 'JPY', 'apostrophePoint', "¥123'456"],
    [1234567, 'KWD', 'pointComma', 'KWD 1.234,567'],
    [1234567, 'KWD', 'commaPoint', 'KWD 1,234.567'],
    [1234567, 'KWD', 'spaceComma', 'KWD 1 234,567'],
    [1234567, 'KWD', 'apostrophePoint', "KWD 1'234.567"],
    [-123456, 'EUR', 'pointComma', '-€1.234,56'],
    [-5, 'EUR', 'commaPoint', '-€0.05'],
    [0, 'EUR', 'commaPoint', '€0.00'],
    [0, 'JPY', 'commaPoint', '¥0'],
    [99999, 'EUR', 'commaPoint', '€999.99'],
    // As a floating-point number, it would end in .92.
    [9007199254740993n, 'EUR', 'commaPoint', '€90,071,992,547,409.93'],
  ])('shows %s minor units of %s in %s as %s', (amount, currency, f, text) => {
    expect(format(amount, currency, f)).toBe(text);
  });

  it.each<[string, NumberFormat, string]>([
    ['de-DE', 'commaPoint', '-1,234.56 €'],
    ['de-AT', 'apostrophePoint', "-€ 1'234.56"],
    ['en-IN', 'pointComma', '-€1.234,56'],
    // Has digits of its own.
    ['mr', 'commaPoint', '-€1,234.56'],
  ])(
    'places the sign and the currency as usual in %s',
    (language, numbers, text) => {
      expect(format(-123456, 'EUR', numbers, language)).toBe(text);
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
