import { InjectionToken, makeStateKey } from '@angular/core';
import { injectAppliedPreference } from './applied-preference';
import { injectAutomaticFormat, usualAmount } from './automatic-format';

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
    factory: () =>
      injectAppliedPreference(
        AUTOMATIC_CURRENCY_POSITION,
        (preferences) => preferences.currencyPosition,
      ),
  },
);

/** What "Automatic" results in: where the currency usually stands in the browser's language. */
export const AUTOMATIC_CURRENCY_POSITION = new InjectionToken<CurrencyPosition>(
  'AUTOMATIC_CURRENCY_POSITION',
  {
    providedIn: 'root',
    factory: () =>
      injectAutomaticFormat(automaticCurrencyPositionKey, (language) => {
        const parts = usualAmount(language);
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
    factory: () =>
      injectAppliedPreference(
        AUTOMATIC_CURRENCY_DISPLAY,
        (preferences) => preferences.currencyDisplay,
      ),
  },
);

/** What "Automatic" results in: the symbol, except in the languages that usually write the code, such as Swiss German. */
export const AUTOMATIC_CURRENCY_DISPLAY = new InjectionToken<CurrencyDisplay>(
  'AUTOMATIC_CURRENCY_DISPLAY',
  {
    providedIn: 'root',
    factory: () =>
      injectAutomaticFormat(automaticCurrencyDisplayKey, (language) =>
        usualAmount(language).some(
          ({ type, value }) => type === 'currency' && value === 'EUR',
        )
          ? 'code'
          : 'symbol',
      ),
  },
);
