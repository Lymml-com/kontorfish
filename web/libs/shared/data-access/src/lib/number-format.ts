import { inject, InjectionToken, makeStateKey } from '@angular/core';
import { injectAutomaticFormat } from './automatic-format';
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

/** What "Automatic" results in: the usual format for the browser's language. */
export const AUTOMATIC_NUMBER_FORMAT = new InjectionToken<NumberFormat>(
  'AUTOMATIC_NUMBER_FORMAT',
  {
    providedIn: 'root',
    factory: () => injectAutomaticFormat(automaticNumberFormatKey, usualFormat),
  },
);

/**
 * The format that comes closest to how the amount is written. The decimal separator always matches. It takes an amount
 * because some languages write other numbers differently, such as German in Austria.
 */
function usualFormat(amount: Intl.NumberFormatPart[]): NumberFormat {
  const separator = (type: Intl.NumberFormatPartTypes) =>
    amount.find((part) => part.type === type)?.value;

  const group = separator('group');
  if (separator('decimal') === ',') {
    return group === '.' ? 'pointComma' : 'spaceComma';
  }
  return group === "'" || group === '\u2019' ? 'apostrophePoint' : 'commaPoint';
}
