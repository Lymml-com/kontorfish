import { computed, inject, Signal } from '@angular/core';
import { TIME_ZONE } from './time-zone';

/**
 * The day it is in the User's time zone when the page opens, such as `2026-12-31`, or `null` if this browser doesn't
 * know the time zone.
 */
export function injectToday(): Signal<string | null> {
  const timeZone = inject(TIME_ZONE);
  const opened = new Date();
  return computed(() => todayIn(timeZone(), opened));
}

/** The day it is now in the time zone, or `null` if this browser doesn't know it. */
export function todayIn(timeZone: string, now = new Date()): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const part = (wanted: string) =>
      parts.find(({ type }) => type === wanted)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return null;
  }
}
