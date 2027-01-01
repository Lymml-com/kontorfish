import { computed, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { FIRST_DAY_OF_WEEK } from './first-day-of-week';
import { TIME_ZONE } from './time-zone';
import { todayIn } from './today';

/** The days that a period covers, such as `2026-12-31`, both included and as the API takes them. All time has none. */
export interface PeriodDays {
  from?: string;
  to?: string;
}

const dayMs = 24 * 60 * 60 * 1000;

const toDay = (utc: number): string => new Date(utc).toISOString().slice(0, 10);
const addDays = (day: string, count: number): string =>
  toDay(Date.parse(day) + count * dayMs);

export type FirstDayOfWeek =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

/** The first day of the week until a User chooses another one. */
export const defaultFirstDayOfWeek: FirstDayOfWeek = 'monday';

const weekdayNumber: Record<FirstDayOfWeek, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

type CalendarUnit = 'day' | 'week' | 'month' | 'year';

/** The first day of the unit that contains `day`, or of the one `offset` units later. */
function startOf(
  unit: CalendarUnit,
  day: string,
  offset: number,
  firstDayOfWeek: FirstDayOfWeek,
): string {
  const [year, month] = day.split('-').map(Number);
  switch (unit) {
    case 'day':
      return addDays(day, offset);
    case 'week': {
      const daysSinceFirst =
        (new Date(day).getUTCDay() - weekdayNumber[firstDayOfWeek] + 7) % 7;
      return addDays(day, offset * 7 - daysSinceFirst);
    }
    case 'month':
      return toDay(Date.UTC(year, month - 1 + offset, 1));
    case 'year':
      return toDay(Date.UTC(year + offset, 0, 1));
  }
}

/** The whole unit that contains `day`, or the one `offset` units later, even if it isn't over yet. */
const wholeUnit = (
  unit: CalendarUnit,
  day: string,
  offset: number,
  firstDayOfWeek: FirstDayOfWeek,
): Required<PeriodDays> => ({
  from: startOf(unit, day, offset, firstDayOfWeek),
  to: addDays(startOf(unit, day, offset + 1, firstDayOfWeek), -1),
});

const calendar = (unit: CalendarUnit, offset: number) => ({
  kind: unit,
  daysOn: (today: string, firstDayOfWeek: FirstDayOfWeek): PeriodDays =>
    wholeUnit(unit, today, offset, firstDayOfWeek),
});

const lastDays = (count: number) => ({
  kind: 'custom' as const,
  daysOn: (today: string): PeriodDays => ({
    from: addDays(today, 1 - count),
    to: today,
  }),
});

function twelveMonthsUntil(to: string): Required<PeriodDays> {
  const [year, month, day] = to.split('-').map(Number);
  // A year before February 29 is February 28.
  const lastDayOfMonth = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
  const yearBefore = Date.UTC(
    year - 1,
    month - 1,
    Math.min(day, lastDayOfMonth),
  );
  return { from: addDays(toDay(yearBefore), 1), to };
}

function twelveMonthsFrom(from: string): Required<PeriodDays> {
  const [year, month, day] = from.split('-').map(Number);
  return { from, to: addDays(toDay(Date.UTC(year + 1, month - 1, day)), -1) };
}

/** The ready-made periods (ADR 0023) with the days that each covers, given today, and what it is once it is fixed. */
const readyMade = {
  last7Days: lastDays(7),
  last30Days: lastDays(30),
  last90Days: lastDays(90),
  last12Months: {
    kind: 'twelveMonths',
    daysOn: (today: string) => twelveMonthsUntil(today),
  },
  today: calendar('day', 0),
  yesterday: calendar('day', -1),
  thisWeek: calendar('week', 0),
  previousWeek: calendar('week', -1),
  thisMonth: calendar('month', 0),
  previousMonth: calendar('month', -1),
  thisYear: calendar('year', 0),
  previousYear: calendar('year', -1),
  allTime: {
    kind: 'custom',
    daysOn: () => ({}),
  },
} as const satisfies Record<
  string,
  {
    kind: FixedPeriodKind;
    daysOn: (today: string, firstDayOfWeek: FirstDayOfWeek) => PeriodDays;
  }
>;

/** How a fixed period is named and shifted: a custom one by its number of days, the others by what they are. */
type FixedPeriodKind = CalendarUnit | 'twelveMonths' | 'custom';

const fixedKinds: readonly FixedPeriodKind[] = [
  'day',
  'week',
  'month',
  'year',
  'twelveMonths',
  'custom',
];

/** A period that was shifted or entered. It doesn't follow today. */
export interface FixedPeriod extends Required<PeriodDays> {
  kind: FixedPeriodKind;
}

export type ReadyMadePeriod = keyof typeof readyMade;

/** What a User chose. A ready-made one is kept as the choice, not as its days, so that it follows today. */
export type Period = ReadyMadePeriod | FixedPeriod;

const readyMadePeriods = Object.keys(readyMade) as ReadyMadePeriod[];

/** What a view shows without a choice. */
export const defaultPeriod: ReadyMadePeriod = 'last12Months';

export function daysOf(
  period: Period,
  today: string,
  firstDayOfWeek: FirstDayOfWeek,
): PeriodDays {
  if (typeof period === 'string')
    return readyMade[period].daysOn(today, firstDayOfWeek);
  const { from, to } = period;
  return { from, to };
}

/** The API accepts no transaction before it. */
const firstPossibleDay = '1900-01-01';

/**
 * The fixed period right before or after this one, or `undefined` if it can't be shifted there: all time never, and no
 * other one beyond the period that contains today.
 */
export function shiftPeriod(
  period: Period,
  direction: 'back' | 'forward',
  today: string,
  firstDayOfWeek: FirstDayOfWeek,
): FixedPeriod | undefined {
  const { from, to } = daysOf(period, today, firstDayOfWeek);
  if (!from || !to) return undefined;
  const isBack = direction === 'back';
  if (isBack ? from <= firstPossibleDay : to >= today) return undefined;

  const { kind } = typeof period === 'string' ? readyMade[period] : period;
  // Counted from the edge that they share, so that no day is in both or in neither.
  const dayBefore = addDays(from, -1);
  const dayAfter = addDays(to, 1);
  switch (kind) {
    case 'custom': {
      const daysBetween = (Date.parse(to) - Date.parse(from)) / dayMs;
      return isBack
        ? { kind, from: addDays(dayBefore, -daysBetween), to: dayBefore }
        : { kind, from: dayAfter, to: addDays(dayAfter, daysBetween) };
    }
    case 'twelveMonths':
      return {
        kind,
        ...(isBack ? twelveMonthsUntil(dayBefore) : twelveMonthsFrom(dayAfter)),
      };
    default:
      return {
        kind,
        ...wholeUnit(kind, isBack ? dayBefore : dayAfter, 0, firstDayOfWeek),
      };
  }
}

const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  // Some browsers take February 30 for a day in March.
  toDay(Date.parse(value)) === value;

/**
 * The fixed period with these values, unless they aren't days, not those of what it is said to be, or all after today.
 * Its last day can be after today, because shifting forward can lead to such a period.
 */
function toFixedPeriod(
  value: string | null | undefined,
  from: string,
  to: string,
  today: string,
  firstDayOfWeek: FirstDayOfWeek,
): FixedPeriod | undefined {
  const kind = fixedKinds.find((kind) => kind === value);
  if (!kind || !isDay(from) || !isDay(to) || from > to || from > today) {
    return undefined;
  }
  const isWhole =
    kind === 'custom' ||
    (kind === 'twelveMonths'
      ? twelveMonthsUntil(to).from === from || twelveMonthsFrom(from).to === to
      : wholeUnit(kind, from, 0, firstDayOfWeek).from === from &&
        wholeUnit(kind, from, 0, firstDayOfWeek).to === to);
  return isWhole ? { kind, from, to } : undefined;
}

/** The period in the query parameters of an address, or the default if there is none or an invalid one. */
export function readPeriod(
  params: { get(name: string): string | null | undefined },
  today: string,
  firstDayOfWeek: FirstDayOfWeek,
): Period {
  const value = params.get('period');
  return (
    readyMadePeriods.find((period) => period === value) ??
    toFixedPeriod(
      value,
      params.get('from') ?? '',
      params.get('to') ?? '',
      today,
      firstDayOfWeek,
    ) ??
    defaultPeriod
  );
}

/**
 * The query parameters that hold the period, also for links to other views that have one. Those that are `null` don't
 * apply to it, and are removed when they are merged into an address.
 */
export function toPeriodParams(period: Period): Params {
  if (typeof period === 'string') return { period, from: null, to: null };
  const { kind, from, to } = period;
  return { period: kind, from, to };
}

function isSamePeriod(a: Period, b: Period): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.kind === b.kind && a.from === b.from && a.to === b.to;
}

/** What `kf-period-field` shows and offers on the page that calls it, which has the period in its address. */
export function injectPagePeriod(firstDayOfWeek?: () => FirstDayOfWeek): {
  period: Signal<Period>;
  /** Today in the User's time zone, the latest day that a User can enter. */
  today: Signal<string>;
  /** What the period becomes if it is shifted, where that is possible. */
  neighbours: Signal<{ back?: FixedPeriod; forward?: FixedPeriod }>;
  /** Adds an entry to the browser's history, so that Back returns to the period before. */
  choose: (period: Period) => Promise<boolean>;
} {
  // Resolved here, while still in an injection context, not in the computed below.
  const firstDayOfWeekValue = inject(FIRST_DAY_OF_WEEK);
  const firstDay = firstDayOfWeek ?? (() => firstDayOfWeekValue);
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const params = toSignal(route.queryParamMap, { requireSync: true });
  const today = injectTodayFor(params);
  const period = computed(() => readPeriod(params(), today(), firstDay()), {
    equal: isSamePeriod,
  });
  return {
    period,
    today,
    neighbours: computed(() => ({
      back: shiftPeriod(period(), 'back', today(), firstDay()),
      forward: shiftPeriod(period(), 'forward', today(), firstDay()),
    })),
    choose: (period) =>
      router.navigate([], {
        relativeTo: route,
        queryParams: toPeriodParams(period),
        queryParamsHandling: 'merge',
      }),
  };
}

/**
 * Today in the User's time zone. It is worked out again whenever `choice` or a signal that it reads changes, because a
 * store or a page can stay open for days.
 */
function injectTodayFor(choice: () => unknown): Signal<string> {
  const timeZone = inject(TIME_ZONE);
  return computed(() => {
    choice();
    // Like the API, which uses UTC for a time zone that it doesn't know.
    return todayIn(timeZone()) ?? toDay(Date.now());
  });
}

/** The days that the period covers in the User's time zone, which follow today as the period changes. */
export function injectPeriodDays(
  period: () => Period,
  firstDayOfWeek?: () => FirstDayOfWeek,
): Signal<PeriodDays> {
  // Resolved here, while still in an injection context, not in the computed below.
  const firstDayOfWeekValue = inject(FIRST_DAY_OF_WEEK);
  const firstDay = firstDayOfWeek ?? (() => firstDayOfWeekValue);
  const today = injectTodayFor(period);
  return computed(() => daysOf(period(), today(), firstDay()), {
    equal: (a, b) => a.from === b.from && a.to === b.to,
  });
}
