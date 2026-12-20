import { ApplicationRef, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { injectToday } from './today';

@Component({ template: '{{ today() }}' })
class Page {
  readonly today = injectToday();
}

describe('injectToday', () => {
  // Only the clock, because Angular renders with timers.
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T10:30Z') }),
  );
  afterEach(() => vi.useRealTimers());

  it.each([
    ['Pacific/Midway', '2026-12-31'],
    ['Pacific/Kiritimati', '2027-01-02'],
    // The User then has to enter the day.
    ['Mars/Olympus_Mons', null],
  ])('is the day it is in %s', async (timeZone, day) => {
    TestBed.configureTestingModule({
      providers: [{ provide: TIME_ZONE, useValue: () => timeZone }],
    });

    const page = TestBed.createComponent(Page);
    expect(page.componentInstance.today()).toBeNull();
    page.autoDetectChanges();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(page.componentInstance.today()).toBe(day);
  });
});
