import { inject, InjectionToken } from '@angular/core';
import { ChosenPreferences, Preferences } from './preferences';

/** What applies for a Preference: what the User has chosen, otherwise what "Automatic" results in. */
export function injectAppliedPreference<T>(
  automaticToken: InjectionToken<T>,
  choice: (preferences: Preferences) => 'automatic' | T,
): T {
  // Always injected, so that the server hands it to the browser even if it isn't used.
  const automatic = inject(automaticToken);
  const chosen = choice(inject(ChosenPreferences).value);
  return chosen === 'automatic' ? automatic : chosen;
}
