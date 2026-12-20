import { inject, InjectionToken } from '@angular/core';
import { FORMAT_LANGUAGE } from './language';
import { NUMBER_FORMAT, NumberFormat } from './number-format';

/** Everything that decides how amounts are shown and read. */
export interface MoneyFormat {
  numbers: NumberFormat;
  /** The language whose usual places for the sign and the currency are used. */
  language: string;
}

/** For the pages that show or read amounts. */
export const MONEY_FORMAT = new InjectionToken<MoneyFormat>('MONEY_FORMAT', {
  providedIn: 'root',
  factory: () => ({
    numbers: inject(NUMBER_FORMAT),
    language: inject(FORMAT_LANGUAGE),
  }),
});
