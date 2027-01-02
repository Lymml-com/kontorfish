import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  daysOfWeek,
  FIRST_DAY_OF_WEEK,
  FirstDayOfWeek,
} from './first-day-of-week';
import {
  daysOf,
  injectPagePeriod,
  injectPeriodDays,
  Period,
  readPeriod,
  shiftPeriod,
  toPeriodParams,
} from './period';
import { TIME_ZONE } from './time-zone';

describe('daysOf', () => {
  // A Friday.
  const newYear = '2027-01-01';

  it.each<[Period, string, string, string]>([
    ['last7Days', newYear, '2026-12-26', '2027-01-01'],
    ['last30Days', newYear, '2026-12-03', '2027-01-01'],
    ['last90Days', newYear, '2026-10-04', '2027-01-01'],
    ['last90Days', '2028-03-01', '2027-12-03', '2028-03-01'],
    ['last12Months', newYear, '2026-01-02', '2027-01-01'],
    ['last12Months', '2027-12-31', '2027-01-01', '2027-12-31'],
    ['last12Months', '2028-02-29', '2027-03-01', '2028-02-29'],
    ['last12Months', '2029-02-28', '2028-02-29', '2029-02-28'],
    ['today', newYear, '2027-01-01', '2027-01-01'],
    ['yesterday', newYear, '2026-12-31', '2026-12-31'],
    ['yesterday', '2028-03-01', '2028-02-29', '2028-02-29'],
    ['thisWeek', newYear, '2026-12-28', '2027-01-03'],
    ['thisWeek', '2026-12-28', '2026-12-28', '2027-01-03'],
    ['thisWeek', '2027-01-03', '2026-12-28', '2027-01-03'],
    ['previousWeek', newYear, '2026-12-21', '2026-12-27'],
    ['previousWeek', '2027-01-04', '2026-12-28', '2027-01-03'],
    ['thisMonth', newYear, '2027-01-01', '2027-01-31'],
    ['thisMonth', '2028-02-10', '2028-02-01', '2028-02-29'],
    ['previousMonth', newYear, '2026-12-01', '2026-12-31'],
    ['previousMonth', '2027-03-31', '2027-02-01', '2027-02-28'],
    ['thisYear', newYear, '2027-01-01', '2027-12-31'],
    ['previousYear', newYear, '2026-01-01', '2026-12-31'],
  ])('%s on %s is from %s to %s', (period, today, from, to) => {
    expect(daysOf(period, today, 'monday')).toEqual({ from, to });
  });

  it.each<[FirstDayOfWeek, string, string, string]>([
    ['monday', '2026-12-21', '2026-12-28', '2027-01-03'],
    ['tuesday', '2026-12-22', '2026-12-29', '2027-01-04'],
    ['wednesday', '2026-12-23', '2026-12-30', '2027-01-05'],
    ['thursday', '2026-12-24', '2026-12-31', '2027-01-06'],
    ['friday', '2026-12-25', '2027-01-01', '2027-01-07'],
    ['saturday', '2026-12-19', '2026-12-26', '2027-01-01'],
    ['sunday', '2026-12-20', '2026-12-27', '2027-01-02'],
  ])(
    'begins weeks on %s: the previous one on %s, this one from %s to %s',
    (firstDayOfWeek, previous, first, last) => {
      const dayBeforeFirst = new Date(Date.parse(first) - 86_400_000)
        .toISOString()
        .slice(0, 10);
      // The week is the same on its first day, in it and on its last day.
      for (const today of [first, newYear, last]) {
        expect(daysOf('thisWeek', today, firstDayOfWeek)).toEqual({
          from: first,
          to: last,
        });
        expect(daysOf('previousWeek', today, firstDayOfWeek)).toEqual({
          from: previous,
          to: dayBeforeFirst,
        });
      }
    },
  );

  it('limits nothing for all time', () => {
    expect(daysOf('allTime', newYear, 'monday')).toEqual({});
  });
});

describe('shiftPeriod', () => {
  // A Friday.
  const newYear = '2027-01-01';

  /** The days after shifting that many times, each time what the last one resulted in. */
  function shifted(
    period: Period,
    times: number,
    today: string,
    firstDayOfWeek: FirstDayOfWeek = 'monday',
  ) {
    let current: Period | undefined = period;
    for (let i = 0; i < Math.abs(times) && current; i++) {
      current = shiftPeriod(
        current,
        times < 0 ? 'back' : 'forward',
        today,
        firstDayOfWeek,
      );
    }
    const { from, to } = current ? daysOf(current, today, firstDayOfWeek) : {};
    return [from, to];
  }

  it.each<[Period, number, string, string, string]>([
    ['today', -1, '2028-03-01', '2028-02-29', '2028-02-29'],
    ['yesterday', -2, newYear, '2026-12-29', '2026-12-29'],
    ['yesterday', 1, newYear, '2027-01-01', '2027-01-01'],
    ['thisWeek', -1, newYear, '2026-12-21', '2026-12-27'],
    ['previousWeek', 1, newYear, '2026-12-28', '2027-01-03'],
    ['previousWeek', -1, '2027-01-08', '2026-12-21', '2026-12-27'],
    ['thisMonth', -1, '2027-03-31', '2027-02-01', '2027-02-28'],
    ['thisMonth', -2, '2027-03-31', '2027-01-01', '2027-01-31'],
    ['thisMonth', -1, '2028-03-31', '2028-02-01', '2028-02-29'],
    ['previousMonth', -1, newYear, '2026-11-01', '2026-11-30'],
    ['previousMonth', -12, newYear, '2025-12-01', '2025-12-31'],
    ['previousMonth', 1, newYear, '2027-01-01', '2027-01-31'],
    ['thisYear', -3, newYear, '2024-01-01', '2024-12-31'],
    ['previousYear', 1, newYear, '2027-01-01', '2027-12-31'],
    ['last7Days', -1, newYear, '2026-12-19', '2026-12-25'],
    ['last30Days', -1, '2026-12-30', '2026-11-01', '2026-11-30'],
    // By its 30 days, although it has just covered a whole month.
    ['last30Days', -2, '2026-12-30', '2026-10-02', '2026-10-31'],
    ['last90Days', -1, '2028-03-01', '2027-09-04', '2027-12-02'],
    ['last12Months', -1, newYear, '2025-01-02', '2026-01-01'],
    ['last12Months', -1, '2028-02-29', '2026-03-01', '2027-02-28'],
    ['last12Months', -1, '2029-02-28', '2027-03-01', '2028-02-28'],
    ['last12Months', -2, '2029-02-28', '2026-03-01', '2027-02-28'],
  ])('%s by %i on %s is from %s to %s', (period, times, today, from, to) => {
    expect(shifted(period, times, today)).toEqual([from, to]);
  });

  it.each<[FirstDayOfWeek, string[][]]>([
    [
      'monday',
      [
        ['2026-12-21', '2026-12-27'],
        ['2026-12-14', '2026-12-20'],
      ],
    ],
    [
      'tuesday',
      [
        ['2026-12-22', '2026-12-28'],
        ['2026-12-15', '2026-12-21'],
      ],
    ],
    [
      'wednesday',
      [
        ['2026-12-23', '2026-12-29'],
        ['2026-12-16', '2026-12-22'],
      ],
    ],
    [
      'thursday',
      [
        ['2026-12-24', '2026-12-30'],
        ['2026-12-17', '2026-12-23'],
      ],
    ],
    [
      'friday',
      [
        ['2026-12-25', '2026-12-31'],
        ['2026-12-18', '2026-12-24'],
      ],
    ],
    [
      'saturday',
      [
        ['2026-12-19', '2026-12-25'],
        ['2026-12-12', '2026-12-18'],
      ],
    ],
    [
      'sunday',
      [
        ['2026-12-20', '2026-12-26'],
        ['2026-12-13', '2026-12-19'],
      ],
    ],
  ])(
    'moves a week that begins on %s by seven days, back and forward',
    (firstDayOfWeek, [previous, beforePrevious]) => {
      const shiftWeek = (period: Period, times: number) =>
        shifted(period, times, newYear, firstDayOfWeek);
      expect(shiftWeek('thisWeek', -1)).toEqual(previous);
      expect(shiftWeek('thisWeek', -2)).toEqual(beforePrevious);
      expect(shiftWeek('previousWeek', -1)).toEqual(beforePrevious);

      const [from, to] = beforePrevious;
      const fixed: Period = { kind: 'week', from, to };
      expect(shiftWeek(fixed, 1)).toEqual(previous);
      const { from: first, to: last } = daysOf(
        'thisWeek',
        newYear,
        firstDayOfWeek,
      );
      expect(shiftWeek(fixed, 2)).toEqual([first, last]);
      expect(shiftWeek(fixed, 3)).toEqual([undefined, undefined]);
    },
  );

  it('moves a custom period by its number of days, without a gap', () => {
    const holiday = {
      kind: 'custom',
      from: '2028-02-20',
      to: '2028-02-29',
    } as const;
    expect(shifted(holiday, 1, '2029-01-01')).toEqual([
      '2028-03-01',
      '2028-03-10',
    ]);
    expect(shifted(holiday, -1, '2029-01-01')).toEqual([
      '2028-02-10',
      '2028-02-19',
    ]);
  });

  it.each<[Period, string]>([
    ['last12Months', '2028-02-29'],
    ['last12Months', '2029-02-28'],
    ['last12Months', '2028-03-01'],
    ['thisMonth', '2028-03-31'],
    ['thisWeek', newYear],
    ['last90Days', '2028-03-31'],
  ])(
    'has no day of %s on %s in two neighbouring periods, nor in none',
    (period, today) => {
      const dayAfter = (day = '') =>
        new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
      let later = period;
      for (let i = 0; i < 6; i++) {
        const earlier = shiftPeriod(later, 'back', today, 'monday');
        if (!earlier) throw new Error('There is always an earlier one.');
        const { from } = daysOf(later, today, 'monday');
        expect(dayAfter(daysOf(earlier, today, 'monday').to)).toBe(from);
        const again = shiftPeriod(earlier, 'forward', today, 'monday');
        expect(again && daysOf(again, today, 'monday').from).toBe(from);
        later = earlier;
      }
    },
  );

  it.each<Period>([
    'today',
    'thisWeek',
    'thisMonth',
    'thisYear',
    'last7Days',
    'last12Months',
    { kind: 'custom', from: '2026-12-20', to: newYear },
    { kind: 'month', from: '2027-01-01', to: '2027-01-31' },
  ])('goes no further forward than today for %o', (period) => {
    expect(shiftPeriod(period, 'forward', newYear, 'monday')).toBeUndefined();
  });

  it('can go forward to the period with today, even if that has days to come', () => {
    const december = { kind: 'custom', from: '2026-12-12', to: '2026-12-31' };
    expect(shifted(december as Period, 1, newYear)).toEqual([
      '2027-01-01',
      '2027-01-20',
    ]);
  });

  it("can't shift all time", () => {
    expect(shiftPeriod('allTime', 'back', newYear, 'monday')).toBeUndefined();
    expect(
      shiftPeriod('allTime', 'forward', newYear, 'monday'),
    ).toBeUndefined();
  });

  it('goes back only as far as transactions can', () => {
    const first: Period = {
      kind: 'year',
      from: '1900-01-01',
      to: '1900-12-31',
    };
    expect(shiftPeriod(first, 'back', newYear, 'monday')).toBeUndefined();
  });

  it('results in a period that no longer follows today', () => {
    const december = shiftPeriod('thisMonth', 'back', newYear, 'monday');
    expect(december && daysOf(december, '2030-06-15', 'monday')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});

describe('readPeriod', () => {
  it.each<[FirstDayOfWeek, string, string]>([
    ['monday', '2026-12-21', '2026-12-27'],
    ['tuesday', '2026-12-22', '2026-12-28'],
    ['wednesday', '2026-12-23', '2026-12-29'],
    ['thursday', '2026-12-24', '2026-12-30'],
    ['friday', '2026-12-25', '2026-12-31'],
    ['saturday', '2026-12-19', '2026-12-25'],
    ['sunday', '2026-12-20', '2026-12-26'],
  ])(
    'accepts only weeks that begin on %s if the first day of the week is that',
    (firstDayOfWeek, from, to) => {
      const week: Period = { kind: 'week', from, to };
      const params = new Map(Object.entries(toPeriodParams(week)));
      const accepting = daysOfWeek.filter(
        (day) => readPeriod(params, '2027-01-01', day) !== 'last12Months',
      );
      expect(accepting).toEqual([firstDayOfWeek]);
      expect(readPeriod(params, '2027-01-01', firstDayOfWeek)).toEqual(week);
    },
  );

  it.each<[string, string]>([
    ['2026-12-20', '2026-12-25'],
    ['2026-12-20', '2026-12-27'],
    ['2026-12-20', '2027-01-02'],
  ])('is the default for a week from %s to %s', (from, to) => {
    const params = new Map(Object.entries({ period: 'week', from, to }));
    expect(readPeriod(params, '2027-01-01', 'sunday')).toBe('last12Months');
  });
});

describe('injectPeriodDays', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2027-01-01T10:30Z') }));
  afterEach(() => vi.useRealTimers());

  it('follows the time zone, and today with each choice', () => {
    const timeZone = signal('Pacific/Midway');
    const period = signal<Period>('today');
    TestBed.configureTestingModule({
      providers: [{ provide: TIME_ZONE, useValue: timeZone }],
    });
    const days = TestBed.runInInjectionContext(() => injectPeriodDays(period));

    expect(days()).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    timeZone.set('Pacific/Kiritimati');
    expect(days()).toEqual({ from: '2027-01-02', to: '2027-01-02' });
    vi.setSystemTime(new Date('2027-01-05T10:30Z'));
    period.set('yesterday');
    expect(days()).toEqual({ from: '2027-01-05', to: '2027-01-05' });
    // The API uses UTC for a name that it doesn't know, too.
    timeZone.set('Mars/Olympus_Mons');
    expect(days()).toEqual({ from: '2027-01-04', to: '2027-01-04' });
  });

  it.each<[FirstDayOfWeek, string, string]>([
    ['sunday', '2026-12-27', '2027-01-02'],
    ['saturday', '2026-12-26', '2027-01-01'],
  ])(
    "covers this week from the User's first day, %s",
    (firstDayOfWeek, from, to) => {
      TestBed.configureTestingModule({
        providers: [
          { provide: TIME_ZONE, useValue: signal('UTC') },
          { provide: FIRST_DAY_OF_WEEK, useValue: firstDayOfWeek },
        ],
      });
      const days = TestBed.runInInjectionContext(() =>
        injectPeriodDays(() => 'thisWeek'),
      );

      expect(days()).toEqual({ from, to });
    },
  );
});

describe("the period in a page's address", () => {
  @Component({ template: '' })
  class Page {
    readonly period = injectPagePeriod();
  }

  beforeEach(() =>
    vi.useFakeTimers({
      now: new Date('2027-01-01T10:30Z'),
      toFake: ['Date'],
    }),
  );
  afterEach(() => vi.useRealTimers());

  async function open(
    address: string,
    timeZone = signal('UTC'),
    firstDayOfWeek: FirstDayOfWeek = 'monday',
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'page', component: Page }]),
        { provide: TIME_ZONE, useValue: timeZone },
        { provide: FIRST_DAY_OF_WEEK, useValue: firstDayOfWeek },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const { period } = await harness.navigateByUrl(address, Page);
    return { ...period, harness, router: TestBed.inject(Router) };
  }

  it('is the choice itself', async () => {
    const { period } = await open('/page?period=thisMonth');
    expect(period()).toBe('thisMonth');
  });

  const december = 'from=2026-12-01&to=2026-12-31';
  const holiday = 'from=2026-12-12&to=2026-12-20';

  it.each<[string, Period]>([
    [
      `period=month&${december}`,
      { kind: 'month', from: '2026-12-01', to: '2026-12-31' },
    ],
    [
      'period=week&from=2026-12-28&to=2027-01-03',
      { kind: 'week', from: '2026-12-28', to: '2027-01-03' },
    ],
    [
      `period=custom&${holiday}`,
      { kind: 'custom', from: '2026-12-12', to: '2026-12-20' },
    ],
    [
      'period=custom&from=2026-12-12&to=2026-12-12',
      { kind: 'custom', from: '2026-12-12', to: '2026-12-12' },
    ],
    // Shifting forward can lead to it.
    [
      'period=custom&from=2027-01-01&to=2027-01-20',
      { kind: 'custom', from: '2027-01-01', to: '2027-01-20' },
    ],
  ])('is fixed for %s', async (params, expected) => {
    expect((await open(`/page?${params}`)).period()).toEqual(expected);
  });

  it.each([
    '/page',
    '/page?period=',
    '/page?period=lastCentury',
    '/page?period=toString',
    '/page?period=THISMONTH',
    `/page?${holiday}`,
    `/page?period=lastCentury&${holiday}`,
    '/page?period=custom',
    '/page?period=custom&from=2026-12-12',
    '/page?period=custom&to=2026-12-12',
    '/page?period=custom&from=2026-12-20&to=2026-12-12',
    '/page?period=custom&from=2026-02-30&to=2026-12-12',
    '/page?period=custom&from=2026-2-3&to=2026-12-12',
    '/page?period=custom&from=yesterday&to=today',
    // Not the days of what they are said to be.
    `/page?period=month&${holiday}`,
    '/page?period=month&from=2026-11-01&to=2026-12-31',
    `/page?period=week&${holiday}`,
    `/page?period=twelveMonths&${december}`,
    // They begin after today.
    '/page?period=custom&from=2027-01-02&to=2027-01-20',
    '/page?period=month&from=2027-02-01&to=2027-02-28',
  ])('is the last 12 months for %s', async (address) => {
    expect((await open(address)).period()).toBe('last12Months');
  });

  it("can't begin after today in the User's time zone", async () => {
    const timeZone = signal('Pacific/Kiritimati');
    const { period } = await open(
      '/page?period=day&from=2027-01-02&to=2027-01-02',
      timeZone,
    );
    expect(period()).toEqual({
      kind: 'day',
      from: '2027-01-02',
      to: '2027-01-02',
    });
    timeZone.set('UTC');
    expect(period()).toBe('last12Months');
  });

  it("has weeks that start on the User's first day, also the ones next to it", async () => {
    const { period, neighbours } = await open(
      '/page?period=week&from=2026-12-20&to=2026-12-26',
      undefined,
      'sunday',
    );

    expect(period()).toEqual({
      kind: 'week',
      from: '2026-12-20',
      to: '2026-12-26',
    });
    expect(neighbours()).toEqual({
      back: { kind: 'week', from: '2026-12-13', to: '2026-12-19' },
      forward: { kind: 'week', from: '2026-12-27', to: '2027-01-02' },
    });
  });

  it('is the last 12 months for a week that starts on another day than the User has chosen', async () => {
    const { period } = await open(
      '/page?period=week&from=2026-12-28&to=2027-01-03',
      undefined,
      'sunday',
    );

    expect(period()).toBe('last12Months');
  });

  it('changes with the choice, which keeps the rest of the address', async () => {
    const { period, choose, router, harness } = await open('/page?sort=name');

    await choose('previousYear');
    expect(router.url).toBe('/page?sort=name&period=previousYear');
    expect(period()).toBe('previousYear');

    await choose({ kind: 'month', from: '2026-12-01', to: '2026-12-31' });
    expect(router.url).toBe(`/page?sort=name&period=month&${december}`);

    await choose('thisYear');
    expect(router.url).toBe('/page?sort=name&period=thisYear');

    await harness.navigateByUrl('/page?period=today');
    expect(period()).toBe('today');
  });

  it('leads to the ones next to it, and to none after today', async () => {
    const { period, choose, today, neighbours } = await open(
      '/page?period=thisMonth',
    );
    expect(today()).toBe('2027-01-01');
    expect(neighbours().forward).toBeUndefined();

    const { back } = neighbours();
    await choose(back ?? 'allTime');
    expect(period()).toEqual({
      kind: 'month',
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(neighbours()).toEqual({
      back: { kind: 'month', from: '2026-11-01', to: '2026-11-30' },
      forward: { kind: 'month', from: '2027-01-01', to: '2027-01-31' },
    });
  });

  it.each<Period>([
    'last90Days',
    { kind: 'custom', from: '2026-12-12', to: '2026-12-20' },
    // Twelve months that begin or end on February 29.
    { kind: 'twelveMonths', from: '2028-02-29', to: '2029-02-28' },
    { kind: 'twelveMonths', from: '2027-03-01', to: '2028-02-29' },
    { kind: 'twelveMonths', from: '2027-03-01', to: '2028-02-28' },
  ])('reads back %o as it was written', (period) => {
    const params = new Map(Object.entries(toPeriodParams(period)));
    expect(readPeriod(params, '2029-02-28', 'monday')).toEqual(period);
  });
});
