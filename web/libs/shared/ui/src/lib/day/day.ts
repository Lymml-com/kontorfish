/** How each date format writes a day, given its parts with leading zeros. */
const patterns = {
  dayMonthYearPoint: (year: string, month: string, day: string) =>
    `${day}.${month}.${year}`,
  dayMonthYearSlash: (year: string, month: string, day: string) =>
    `${day}/${month}/${year}`,
  monthDayYearSlash: (year: string, month: string, day: string) =>
    `${month}/${day}/${year}`,
  yearMonthDay: (year: string, month: string, day: string) =>
    `${year}-${month}-${day}`,
} as const;

/** How calendar days are written, named by the order of their parts and the separator between them. */
export type DateFormat = keyof typeof patterns;

export const dateFormats = Object.keys(patterns) as DateFormat[];

/**
 * Shows a calendar day, given as the API sends it, such as `2026-12-31`. Works on the text alone, because a `Date`
 * would convert the day to a time zone.
 */
export function formatDay(day: string, format: DateFormat): string {
  const [year, month, dayOfMonth] = day.split('-');
  return patterns[format](year, month, dayOfMonth);
}
