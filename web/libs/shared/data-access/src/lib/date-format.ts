import { InjectionToken, makeStateKey } from '@angular/core';
import { injectAppliedPreference } from './applied-preference';
import { injectAutomaticFormat } from './automatic-format';

/** How calendar days are written, named by the order of their parts and the separator between them. */
export type DateFormat =
  | 'dayMonthYearPoint'
  | 'dayMonthYearSlash'
  | 'monthDayYearSlash'
  | 'yearMonthDay';

const automaticDateFormatKey = makeStateKey<DateFormat>('automaticDateFormat');

/** How calendar days are written: as the User has chosen, otherwise `AUTOMATIC_DATE_FORMAT`. */
export const DATE_FORMAT = new InjectionToken<DateFormat>('DATE_FORMAT', {
  providedIn: 'root',
  factory: () =>
    injectAppliedPreference(
      AUTOMATIC_DATE_FORMAT,
      (preferences) => preferences.dateFormat,
    ),
});

/** What "Automatic" results in: the usual format for the browser's language. */
export const AUTOMATIC_DATE_FORMAT = new InjectionToken<DateFormat>(
  'AUTOMATIC_DATE_FORMAT',
  {
    providedIn: 'root',
    factory: () => injectAutomaticFormat(automaticDateFormatKey, usualFormat),
  },
);

/** The format that comes closest to how the language writes days. The order of day, month and year always matches. */
function usualFormat(language: string): DateFormat {
  const parts = new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    calendar: 'gregory',
    numberingSystem: 'latn',
  }).formatToParts();
  const first = parts.find(({ type }) =>
    ['day', 'month', 'year'].includes(type),
  )?.type;
  if (first === 'year') return 'yearMonthDay';
  if (first === 'month') return 'monthDayYearSlash';
  const separator = parts[parts.findIndex(({ type }) => type === 'day') + 1];
  return separator.value.includes('.')
    ? 'dayMonthYearPoint'
    : 'dayMonthYearSlash';
}
