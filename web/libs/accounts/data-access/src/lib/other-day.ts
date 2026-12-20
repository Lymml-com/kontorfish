import {
  afterNextRender,
  DestroyRef,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { AUTOMATIC_TIME_ZONE, TIME_ZONE } from '@kontorfish/shared/data-access';

const checkIntervalMs = 30_000;

/**
 * The time zone the User has chosen, while it is on a different day than the device, otherwise `null`. Also `null`
 * until the page runs in the browser, because the server doesn't know the device's time zone.
 */
export function injectTimeZoneOnOtherDay(): Signal<string | null> {
  const applied = inject(TIME_ZONE);
  const device = inject(AUTOMATIC_TIME_ZONE);
  const destroyRef = inject(DestroyRef);
  const result = signal<string | null>(null);

  const check = () => {
    const timeZone = applied();
    result.set(onDifferentDays(timeZone, device()) ? timeZone : null);
  };
  afterNextRender(() => {
    check();
    // Either day can change while the page is open.
    const interval = setInterval(check, checkIntervalMs);
    destroyRef.onDestroy(() => clearInterval(interval));
  });
  return result.asReadonly();
}

/** `false` if this browser doesn't know one of the time zones. */
function onDifferentDays(timeZone: string, other: string): boolean {
  const now = new Date();
  const dayIn = (zone: string) =>
    new Intl.DateTimeFormat('en', {
      timeZone: zone,
      dateStyle: 'short',
    }).format(now);
  try {
    return dayIn(timeZone) !== dayIn(other);
  } catch {
    return false;
  }
}
