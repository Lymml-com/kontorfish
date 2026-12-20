import { formatMoney, parseMoney, totalPerCurrency } from './money';

/** With the no-break spaces of Intl replaced, so that the expectations are readable. */
const format = (amount: number | bigint, currency: string, language: string) =>
  formatMoney({ amount, currency }, language).replace(/[\u00a0\u202f]/g, ' ');

describe('formatMoney', () => {
  it.each([
    [123456, 'EUR', 'en-US', '€1,234.56'],
    [123456, 'EUR', 'de-DE', '1.234,56 €'],
    [-5, 'EUR', 'en-US', '-€0.05'],
    [0, 'EUR', 'en-US', '€0.00'],
    [1234, 'JPY', 'en-US', '¥1,234'],
    [-1234, 'KWD', 'en-US', '-KWD 1.234'],
    // As a floating-point number, it would end in .92.
    [9007199254740993n, 'EUR', 'en-US', '€90,071,992,547,409.93'],
    [900719925474099301n, 'EUR', 'en-US', '€9,007,199,254,740,993.01'],
  ])(
    'shows %s minor units of %s in %s as %s',
    (amount, currency, language, text) => {
      expect(format(amount, currency, language)).toBe(text);
    },
  );
});

describe('parseMoney', () => {
  const parse = (input: string, currency = 'EUR', language = 'en-US') =>
    parseMoney(input, currency, language);

  it.each([
    ['1234.56', 'EUR', 123456],
    ['1234,56', 'EUR', 123456],
    ['0.29', 'EUR', 29],
    ['1.5', 'EUR', 150],
    [' 12 ', 'EUR', 1200],
    ['-12.3', 'EUR', -1230],
    ['\u2212,05', 'EUR', -5],
    ['0', 'EUR', 0],
    ['-0.00', 'EUR', 0],
    ['1234', 'JPY', 1234],
    ['1.234', 'KWD', 1234],
    ['-1234.5', 'KWD', -1234500],
    ['90071992547409.91', 'EUR', Number.MAX_SAFE_INTEGER],
  ])('reads %j in %s as %d minor units', (input, currency, amount) => {
    expect(parse(input, currency)).toEqual({ amount });
  });

  it.each(['', '  '])('reads %j as no amount', (input) => {
    expect(parse(input)).toEqual({ amount: null });
  });

  it.each([
    ['1.234', 'EUR', 'tooManyDecimals'],
    ['1,234', 'EUR', 'tooManyDecimals'],
    ['1.500', 'EUR', 'tooManyDecimals'],
    ['0.1', 'JPY', 'tooManyDecimals'],
    ['0.1234', 'KWD', 'tooManyDecimals'],
    ['1,234.56', 'EUR', 'invalid'],
    ['1 234', 'EUR', 'invalid'],
    ['1.', 'EUR', 'invalid'],
    ['-', 'EUR', 'invalid'],
    ['1e3', 'EUR', 'invalid'],
    ['12 €', 'EUR', 'invalid'],
    ['90071992547409.92', 'EUR', 'tooLarge'],
    ['-90071992547409.92', 'EUR', 'tooLarge'],
  ])('rejects %j in %s as %s', (input, currency, error) => {
    expect(parse(input, currency)).toEqual({ error });
  });

  it("rejects what could be thousands in the User's language", () => {
    expect(parse('1,234', 'KWD', 'en-US')).toEqual({ error: 'invalid' });
    expect(parse('1.234', 'KWD', 'de-DE')).toEqual({ error: 'invalid' });
    expect(parse('1,234', 'KWD', 'de-DE')).toEqual({ amount: 1234 });
    expect(parse('1.234', 'KWD', 'ar-KW')).toEqual({ amount: 1234 });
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
