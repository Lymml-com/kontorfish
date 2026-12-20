import { inject } from '@angular/core';
import { PreferencesService } from '@kontorfish/preferences/api-client';
import { ChosenPreferences } from '@kontorfish/shared/data-access';
import { firstValueFrom } from 'rxjs';

// A hung API must not hold up server-side rendering.
const timeout = 5_000;

/** Loads what the User has chosen. The app waits for it before it starts. */
export function loadPreferences(): Promise<void> {
  const api = inject(PreferencesService);
  return inject(ChosenPreferences).load(() =>
    firstValueFrom(api.getPreferences({ timeout })),
  );
}
