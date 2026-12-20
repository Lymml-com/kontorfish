import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { AUTOMATIC_TIME_ZONE, TIME_ZONE } from '@kontorfish/shared/data-access';

const checkIntervalMs = 30_000;

/**
 * The time zone the User has chosen, while it is on a different day than the device, otherwise `null`. Also `null`
 * until the page runs in the browser.
 */
export function injectTimeZoneOnOtherDay(): Signal<string | null> {
  const applied = inject(TIME_ZONE);
  const device = inject(AUTOMATIC_TIME_ZONE);
  const destroyRef = inject(DestroyRef);
  const now = signal<Date | null>(null);

  afterNextRender(() => {
    now.set(new Date());
    // Either day can change while the page is open.
    const interval = setInterval(() => now.set(new Date()), checkIntervalMs);
    destroyRef.onDestroy(() => clearInterval(interval));
  });
  return computed(() => {
    const moment = now();
    const timeZone = applied();
    return moment && onDifferentDays(moment, timeZone, device())
      ? timeZone
      : null;
  });
}

/** `false` if this browser doesn't know one of the time zones. */
function onDifferentDays(now: Date, timeZone: string, other: string): boolean {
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
