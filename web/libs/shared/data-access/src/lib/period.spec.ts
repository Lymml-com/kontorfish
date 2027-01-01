import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  daysOf,
  injectPagePeriod,
  injectPeriodDays,
  Period,
  readPeriod,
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
    expect(daysOf(period, today)).toEqual({ from, to });
  });

  it('limits nothing for all time', () => {
    expect(daysOf('allTime', newYear)).toEqual({});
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
});

describe("the period in a page's address", () => {
  @Component({ template: '' })
  class Page {
    readonly period = injectPagePeriod();
  }

  async function open(address: string) {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'page', component: Page }])],
    });
    const harness = await RouterTestingHarness.create();
    const { period } = await harness.navigateByUrl(address, Page);
    return { ...period, harness, router: TestBed.inject(Router) };
  }

  it('is the choice itself', async () => {
    const { period } = await open('/page?period=thisMonth');
    expect(period()).toBe('thisMonth');
  });

  it.each([
    '/page',
    '/page?period=',
    '/page?period=lastCentury',
    '/page?period=toString',
    '/page?period=THISMONTH',
  ])('is the last 12 months for %s', async (address) => {
    expect((await open(address)).period()).toBe('last12Months');
  });

  it('changes with the choice, which keeps the rest of the address', async () => {
    const { period, choose, router, harness } = await open('/page?sort=name');

    await choose('previousYear');
    expect(router.url).toBe('/page?sort=name&period=previousYear');
    expect(period()).toBe('previousYear');

    await harness.navigateByUrl('/page?period=today');
    expect(period()).toBe('today');
  });

  it('reads back what was written', () => {
    const { period } = toPeriodParams('last90Days');
    expect(readPeriod(new Map([['period', period]]))).toBe('last90Days');
  });
});
