import { inject, Injector } from '@angular/core';
import { PreferencesService } from '@kontorfish/preferences/api-client';
import {
  ChosenPreferences,
  DATE_FORMAT,
  FIRST_DAY_OF_WEEK,
  MONEY_FORMAT,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import { firstValueFrom } from 'rxjs';

// A hung API must not hold up server-side rendering.
const timeout = 5_000;

/** Loads what the User has chosen. The app waits for it before it starts. */
export async function loadPreferences(): Promise<void> {
  const api = inject(PreferencesService);
  const injector = inject(Injector);
  // First, so that the cookie with the device's time zone is there even if the API is slow.
  inject(TIME_ZONE);
  await inject(ChosenPreferences).load(() =>
    firstValueFrom(api.getPreferences({ timeout })),
  );
  // The server hands over only what it has resolved, and a later page can need it even if this one doesn't.
  injector.get(MONEY_FORMAT);
  injector.get(DATE_FORMAT);
  // Handed over with the Preferences. Resolved here, so that it stays the same until the page is loaded anew.
  injector.get(FIRST_DAY_OF_WEEK);
}
