import { DateFormat, formatDay } from './day';

describe('formatDay', () => {
  it.each<[DateFormat, string, string]>([
    ['dayMonthYearPoint', '31.12.2026', '05.01.1900'],
    ['dayMonthYearSlash', '31/12/2026', '05/01/1900'],
    ['monthDayYearSlash', '12/31/2026', '01/05/1900'],
    ['yearMonthDay', '2026-12-31', '1900-01-05'],
  ])('in %s shows days such as %s and %s', (format, late, early) => {
    expect(formatDay('2026-12-31', format)).toBe(late);
    expect(formatDay('1900-01-05', format)).toBe(early);
  });
});
