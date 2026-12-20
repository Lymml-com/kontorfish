import { afterNextRender, inject, signal, Signal } from '@angular/core';
import { TIME_ZONE } from '@kontorfish/shared/data-access';

/**
 * The day it is in the User's time zone when the page opens, such as `2026-12-31`. `null` until the page runs in the
 * browser, and if this browser doesn't know the time zone.
 */
export function injectToday(): Signal<string | null> {
  const timeZone = inject(TIME_ZONE);
  const today = signal<string | null>(null);
  afterNextRender(() => today.set(dayIn(timeZone())));
  return today.asReadonly();
}

function dayIn(timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (wanted: string) =>
      parts.find(({ type }) => type === wanted)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return null;
  }
}
