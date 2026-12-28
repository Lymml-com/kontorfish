import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/** What the number in an interval counts, in the order in which a form offers them. */
export const intervalUnits = ['weeks', 'months', 'years'] as const;

export type IntervalUnit = (typeof intervalUnits)[number];

/** How often a recurring transaction repeats. */
export interface Interval {
  intervalCount: number;
  intervalUnit: IntervalUnit;
}

/** Returns the function that shows an interval, such as "Every 2 weeks". */
export function injectFormatInterval() {
  const t = injectTranslate(sharedTranslations);
  return ({ intervalCount: count, intervalUnit: unit }: Interval): string =>
    count === 1
      ? t(`interval.${unit}.one`)
      : t(`interval.${unit}.many`, { count });
}
