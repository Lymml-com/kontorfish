import { inject, InjectionToken, makeStateKey } from '@angular/core';
import { injectAutomaticFormat } from './automatic-format';
import { ChosenPreferences } from './preferences';

/** Where the currency stands, seen from the amount. */
export type CurrencyPosition = 'before' | 'after';

/** Whether a currency is shown as `€` or as `EUR`. */
export type CurrencyDisplay = 'symbol' | 'code';

const automaticCurrencyPositionKey = makeStateKey<CurrencyPosition>(
  'automaticCurrencyPosition',
);
const automaticCurrencyDisplayKey = makeStateKey<CurrencyDisplay>(
  'automaticCurrencyDisplay',
);

/** Where the currency stands: as the User has chosen, otherwise `AUTOMATIC_CURRENCY_POSITION`. */
export const CURRENCY_POSITION = new InjectionToken<CurrencyPosition>(
  'CURRENCY_POSITION',
  {
    providedIn: 'root',
    factory: () => {
      // Always injected, so that the server hands it to the browser even if it isn't used.
      const automatic = inject(AUTOMATIC_CURRENCY_POSITION);
      const chosen = inject(ChosenPreferences).value.currencyPosition;
      return chosen === 'automatic' ? automatic : chosen;
    },
  },
);

/** What "Automatic" results in: where the currency usually stands in the browser's language. */
export const AUTOMATIC_CURRENCY_POSITION = new InjectionToken<CurrencyPosition>(
  'AUTOMATIC_CURRENCY_POSITION',
  {
    providedIn: 'root',
    factory: () =>
      injectAutomaticFormat(automaticCurrencyPositionKey, (parts) => {
        const indexOf = (type: Intl.NumberFormatPartTypes) =>
          parts.findIndex((part) => part.type === type);
        return indexOf('currency') < indexOf('integer') ? 'before' : 'after';
      }),
  },
);

/** How a currency is shown: as the User has chosen, otherwise `AUTOMATIC_CURRENCY_DISPLAY`. */
export const CURRENCY_DISPLAY = new InjectionToken<CurrencyDisplay>(
  'CURRENCY_DISPLAY',
  {
    providedIn: 'root',
    factory: () => {
      const automatic = inject(AUTOMATIC_CURRENCY_DISPLAY);
      const chosen = inject(ChosenPreferences).value.currencyDisplay;
      return chosen === 'automatic' ? automatic : chosen;
    },
  },
);

/** What "Automatic" results in: the symbol, except in the languages that usually write the code, such as Swiss German. */
export const AUTOMATIC_CURRENCY_DISPLAY = new InjectionToken<CurrencyDisplay>(
  'AUTOMATIC_CURRENCY_DISPLAY',
  {
    providedIn: 'root',
    factory: () =>
      injectAutomaticFormat(automaticCurrencyDisplayKey, (parts) =>
        parts.some(({ type, value }) => type === 'currency' && value === 'EUR')
          ? 'code'
          : 'symbol',
      ),
  },
);
