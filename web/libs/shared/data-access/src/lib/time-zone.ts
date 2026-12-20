import { inject, InjectionToken } from '@angular/core';
import { ChosenPreferences } from './preferences';

/**
 * Returns the IANA name of the time zone that applies, such as `Europe/Berlin`: the one the User has chosen, even if
 * this browser doesn't know it, otherwise `AUTOMATIC_TIME_ZONE`. It decides which day "today" is. Only for the browser.
 */
export const TIME_ZONE = new InjectionToken<() => string>('TIME_ZONE', {
  providedIn: 'root',
  factory: () => {
    const automatic = inject(AUTOMATIC_TIME_ZONE);
    const preferences = inject(ChosenPreferences);
    return () => {
      const chosen = preferences.value.timeZone;
      return chosen === 'automatic' ? automatic() : chosen;
    };
  },
});

/**
 * Returns what "Automatic" results in: the time zone the device is set to at that moment. Only for the browser,
 * because the server would return its own.
 */
export const AUTOMATIC_TIME_ZONE = new InjectionToken<() => string>(
  'AUTOMATIC_TIME_ZONE',
  {
    providedIn: 'root',
    factory: () => () => new Intl.DateTimeFormat().resolvedOptions().timeZone,
  },
);
