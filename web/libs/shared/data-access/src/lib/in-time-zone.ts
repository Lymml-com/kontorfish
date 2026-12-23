import { inject } from '@angular/core';
import { defer, from, Observable, switchMap } from 'rxjs';
import { ChosenPreferences } from './preferences';
import { DeviceTimeZone, TIME_ZONE } from './time-zone';

/**
 * For saving something that depends on which day it is for the User: sends the request with the time zone that applies
 * once it is sent. If the Preferences couldn't be loaded, it loads them first, because otherwise the device's time zone
 * would decide, although the User may have chosen another. Call it in an injection context.
 */
export function injectInTimeZone(): <T>(
  request: (timeZone: string) => Observable<T>,
) => Observable<T> {
  const preferences = inject(ChosenPreferences);
  const deviceTimeZone = inject(DeviceTimeZone);
  const timeZone = inject(TIME_ZONE);
  return (request) => {
    const sent = defer(() => {
      deviceTimeZone.update();
      return request(timeZone());
    });
    return preferences.unknown
      ? from(preferences.loadIfUnknown()).pipe(switchMap(() => sent))
      : sent;
  };
}
