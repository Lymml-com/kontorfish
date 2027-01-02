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

/** How many days before `day`, such as `2026-12-31`, its week began. */
export function daysSinceWeekBegan(
  day: string,
  firstDayOfWeek: FirstDayOfWeek,
): number {
  // `getUTCDay()` counts from Sunday.
  const daysSinceMonday = new Date(day).getUTCDay() + 6;
  return (daysSinceMonday + 7 - daysOfWeek.indexOf(firstDayOfWeek)) % 7;
}
