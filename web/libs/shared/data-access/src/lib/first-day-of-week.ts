import { inject, InjectionToken } from '@angular/core';
import { ChosenPreferences } from './preferences';

/** In the order in which they follow each other. */
export const daysOfWeek = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export type FirstDayOfWeek = (typeof daysOfWeek)[number];

/** The day on which the User's weeks start: Monday until they choose another one (ADR 0024). */
export const FIRST_DAY_OF_WEEK = new InjectionToken<FirstDayOfWeek>(
  'FIRST_DAY_OF_WEEK',
  {
    providedIn: 'root',
    factory: () => inject(ChosenPreferences).value.firstDayOfWeek,
  },
);

/** How many days before `day`, such as `2026-12-31`, its week began. */
export function daysSinceWeekBegan(
  day: string,
  firstDayOfWeek: FirstDayOfWeek,
): number {
  // `getUTCDay()` counts from Sunday.
  const daysSinceMonday = (new Date(day).getUTCDay() + 6) % 7;
  return (daysSinceMonday + 7 - daysOfWeek.indexOf(firstDayOfWeek)) % 7;
}
