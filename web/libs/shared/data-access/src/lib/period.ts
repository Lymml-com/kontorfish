import { computed, inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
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

type CalendarUnit = 'day' | 'week' | 'month' | 'year';

/** The first day of the unit that contains `day`, or of the one `offset` units later. */
function startOf(unit: CalendarUnit, day: string, offset: number): string {
  const [year, month] = day.split('-').map(Number);
  switch (unit) {
    case 'day':
      return addDays(day, offset);
    case 'week': {
      const daysSinceMonday = (new Date(day).getUTCDay() + 6) % 7;
      return addDays(day, offset * 7 - daysSinceMonday);
    }
    case 'month':
      return toDay(Date.UTC(year, month - 1 + offset, 1));
    case 'year':
      return toDay(Date.UTC(year + offset, 0, 1));
  }
}

/** The whole unit, even if it isn't over yet. */
const calendar =
  (unit: CalendarUnit, offset: number) =>
  (today: string): PeriodDays => ({
    from: startOf(unit, today, offset),
    to: addDays(startOf(unit, today, offset + 1), -1),
  });

const lastDays =
  (count: number) =>
  (today: string): PeriodDays => ({
    from: addDays(today, 1 - count),
    to: today,
  });

function last12Months(today: string): PeriodDays {
  const [year, month, day] = today.split('-').map(Number);
  // A year before February 29 is February 28.
  const lastDayOfMonth = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
  const yearBefore = Date.UTC(
    year - 1,
    month - 1,
    Math.min(day, lastDayOfMonth),
  );
  return { from: addDays(toDay(yearBefore), 1), to: today };
}

/** The ready-made periods (ADR 0023) with the days that each covers, given today. */
const readyMade = {
  last7Days: lastDays(7),
  last30Days: lastDays(30),
  last90Days: lastDays(90),
  last12Months,
  today: calendar('day', 0),
  yesterday: calendar('day', -1),
  thisWeek: calendar('week', 0),
  previousWeek: calendar('week', -1),
  thisMonth: calendar('month', 0),
  previousMonth: calendar('month', -1),
  thisYear: calendar('year', 0),
  previousYear: calendar('year', -1),
  allTime: (): PeriodDays => ({}),
} as const satisfies Record<string, (today: string) => PeriodDays>;

/** What a User chose. It is kept as the choice, not as its days, so that it follows today. */
export type Period = keyof typeof readyMade;

const periods = Object.keys(readyMade) as Period[];

/** What a view shows without a choice. */
export const defaultPeriod: Period = 'last12Months';

export function daysOf(period: Period, today: string): PeriodDays {
  return readyMade[period](today);
}

const periodParam = 'period';

/** The period in the query parameters of an address, or the default if there is none or an invalid one. */
export function readPeriod(params: {
  get(name: string): string | null | undefined;
}): Period {
  const value = params.get(periodParam);
  return periods.find((period) => period === value) ?? defaultPeriod;
}

/** The query parameters that hold the period, also for links to other views that have one. */
export function toPeriodParams(period: Period): Params {
  return { [periodParam]: period };
}

/** The period in the address of the page that calls it, and how to choose another one. */
export function injectPagePeriod(): {
  period: Signal<Period>;
  /** Adds an entry to the browser's history, so that Back returns to the period before. */
  choose: (period: Period) => Promise<boolean>;
} {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const params = toSignal(route.queryParamMap, { requireSync: true });
  return {
    period: computed(() => readPeriod(params())),
    choose: (period) =>
      router.navigate([], {
        relativeTo: route,
        queryParams: toPeriodParams(period),
        queryParamsHandling: 'merge',
      }),
  };
}

/**
 * The days that the period covers in the User's time zone. Which day is today is worked out again whenever `period` or a
 * signal that it reads changes, because a store or a page can stay open for days.
 */
export function injectPeriodDays(period: () => Period): Signal<PeriodDays> {
  const timeZone = inject(TIME_ZONE);
  return computed(
    () =>
      // Like the API, which uses UTC for a time zone that it doesn't know.
      daysOf(period(), todayIn(timeZone()) ?? toDay(Date.now())),
    { equal: (a, b) => a.from === b.from && a.to === b.to },
  );
}
