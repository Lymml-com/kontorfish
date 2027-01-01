import { inject, InjectionToken } from '@angular/core';
import { ChosenPreferences } from './preferences';
import type { FirstDayOfWeek } from './period';

/**
 * The first day of the week: the User's choice directly (ADR 0024). No "Automatic" value and no automatic fallback,
 * so `loadPreferences` resolves it on every page and the server hands it to the browser.
 */
export const FIRST_DAY_OF_WEEK = new InjectionToken<FirstDayOfWeek>(
  'FIRST_DAY_OF_WEEK',
  {
    providedIn: 'root',
    factory: () => inject(ChosenPreferences).value.firstDayOfWeek,
  },
);
