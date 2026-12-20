import { inject, InjectionToken } from '@angular/core';
import {
  CURRENCY_DISPLAY,
  CURRENCY_POSITION,
  CurrencyDisplay,
  CurrencyPosition,
} from './currency-format';
import { NUMBER_FORMAT, NumberFormat } from './number-format';

/** Everything that decides how amounts are shown and read. */
export interface MoneyFormat {
  numbers: NumberFormat;
  currencyPosition: CurrencyPosition;
  currencyDisplay: CurrencyDisplay;
}

/** For the pages that show or read amounts. */
export const MONEY_FORMAT = new InjectionToken<MoneyFormat>('MONEY_FORMAT', {
  providedIn: 'root',
  factory: () => ({
    numbers: inject(NUMBER_FORMAT),
    currencyPosition: inject(CURRENCY_POSITION),
    currencyDisplay: inject(CURRENCY_DISPLAY),
  }),
});
