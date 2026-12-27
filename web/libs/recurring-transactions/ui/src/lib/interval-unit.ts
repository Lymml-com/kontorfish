/** What the number in an interval counts, in the order in which the form offers them. */
export const intervalUnits = ['weeks', 'months', 'years'] as const;

export type IntervalUnitView = (typeof intervalUnits)[number];
