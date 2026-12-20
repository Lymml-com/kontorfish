import {
  inject,
  InjectionToken,
  makeStateKey,
  TransferState,
} from '@angular/core';
import { FORMAT_LANGUAGE } from './language';
import { ChosenPreferences } from './preferences';

/** How numbers are written, named by the separators of the thousands and of the decimal places. */
export type NumberFormat =
  | 'pointComma'
  | 'commaPoint'
  | 'spaceComma'
  | 'apostrophePoint';

const automaticNumberFormatKey = makeStateKey<NumberFormat>(
  'automaticNumberFormat',
);

/** How numbers are written: as the User has chosen, otherwise `AUTOMATIC_NUMBER_FORMAT`. */
export const NUMBER_FORMAT = new InjectionToken<NumberFormat>('NUMBER_FORMAT', {
  providedIn: 'root',
  factory: () => {
    // Always injected, so that the server hands it to the browser even if it isn't used.
    const automatic = inject(AUTOMATIC_NUMBER_FORMAT);
    const chosen = inject(ChosenPreferences).value.numberFormat;
    return chosen === 'automatic' ? automatic : chosen;
  },
});

/**
 * What "Automatic" results in: the usual format for the browser's language. The server hands it to the browser with
 * the page, because the two can know different formats for a language.
 */
export const AUTOMATIC_NUMBER_FORMAT = new InjectionToken<NumberFormat>(
  'AUTOMATIC_NUMBER_FORMAT',
  {
    providedIn: 'root',
    factory: () => {
      const transferState = inject(TransferState);
      const format =
        transferState.get(automaticNumberFormatKey, null) ??
        usualFormat(inject(FORMAT_LANGUAGE));
      transferState.set(automaticNumberFormatKey, format);
      return format;
    },
  },
);

/** The format that comes closest to how amounts are written in the language. The decimal separator always matches. */
function usualFormat(language: string): NumberFormat {
  // For amounts, because some languages write other numbers differently, such as German in Austria.
  const parts = new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'EUR',
    numberingSystem: 'latn',
  }).formatToParts(1234567.8);
  const separator = (type: Intl.NumberFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;

  const group = separator('group');
  if (separator('decimal') === ',') {
    return group === '.' ? 'pointComma' : 'spaceComma';
  }
  return group === "'" || group === '\u2019' ? 'apostrophePoint' : 'commaPoint';
}
