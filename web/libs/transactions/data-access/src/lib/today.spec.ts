import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { injectToday } from './today';

describe('injectToday', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2027-01-01T10:30Z') }));
  afterEach(() => vi.useRealTimers());

  it('is the day it is in the time zone, and follows when that changes', () => {
    const timeZone = signal('Pacific/Midway');
    TestBed.configureTestingModule({
      providers: [{ provide: TIME_ZONE, useValue: timeZone }],
    });
    const today = TestBed.runInInjectionContext(injectToday);

    expect(today()).toBe('2026-12-31');
    timeZone.set('Pacific/Kiritimati');
    expect(today()).toBe('2027-01-02');
    // The User then has to enter the day.
    timeZone.set('Mars/Olympus_Mons');
    expect(today()).toBeNull();
  });
});
