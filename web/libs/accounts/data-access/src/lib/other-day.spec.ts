import { TestBed } from '@angular/core/testing';
import {
  AUTOMATIC_TIME_ZONE,
  ChosenPreferences,
} from '@kontorfish/shared/data-access';
import { injectTimeZoneOnOtherDay } from './other-day';

describe('injectTimeZoneOnOtherDay', () => {
  function setup(moment: string, device: string, chosen: string) {
    vi.useFakeTimers({ now: new Date(moment) });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ChosenPreferences,
          useValue: { value: { timeZone: chosen } },
        },
        { provide: AUTOMATIC_TIME_ZONE, useValue: () => device },
      ],
    });
    const timeZone = TestBed.runInInjectionContext(injectTimeZoneOnOtherDay);
    TestBed.tick();
    return timeZone;
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    // 20:00 on 3 May in New York, 02:00 on 4 May in Berlin.
    ['2026-05-04T00:00:00Z', 'America/New_York', 'Europe/Berlin'],
    // 02:00 on 4 May in Berlin, 20:00 on 3 May in New York.
    ['2026-05-04T00:00:00Z', 'Europe/Berlin', 'America/New_York'],
    // 23:30 on 31 December in London, 00:30 on 1 January in Berlin.
    ['2026-12-31T23:30:00Z', 'Europe/London', 'Europe/Berlin'],
  ])(
    'at %s on a device in %s, returns the chosen %s',
    (moment, device, chosen) => {
      expect(setup(moment, device, chosen)()).toBe(chosen);
    },
  );

  it.each([
    // 14:00 and 08:00 on 4 May.
    ['America/New_York', 'Europe/Berlin'],
    ['Europe/Berlin', 'automatic'],
  ])('on a device in %s, returns nothing for %s', (device, chosen) => {
    expect(setup('2026-05-04T12:00:00Z', device, chosen)()).toBeNull();
  });

  it("returns nothing if the browser doesn't know the chosen time zone", () => {
    const logged = vi.spyOn(console, 'error').mockReturnValue();

    const timeZone = setup(
      '2026-05-04T00:00:00Z',
      'Europe/Berlin',
      'Europe/Atlantis',
    );

    expect(timeZone()).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  it('follows the days while the form is open', () => {
    // 23:30 in Berlin, 22:30 in London.
    const timeZone = setup(
      '2026-05-03T21:30:00Z',
      'Europe/London',
      'Europe/Berlin',
    );
    expect(timeZone()).toBeNull();

    vi.advanceTimersByTime(45 * 60_000);
    expect(timeZone()).toBe('Europe/Berlin');

    vi.advanceTimersByTime(60 * 60_000);
    expect(timeZone()).toBeNull();
  });
});
