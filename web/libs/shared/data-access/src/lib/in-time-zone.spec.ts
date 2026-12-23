import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { injectInTimeZone } from './in-time-zone';
import { ChosenPreferences } from './preferences';
import { DeviceTimeZone, TIME_ZONE } from './time-zone';

describe('a request sent in the time zone that applies', () => {
  function setup({ unknown = false, loads = true } = {}) {
    const timeZone = signal('Europe/Berlin');
    const preferences = {
      unknown,
      loadIfUnknown: vi.fn(async () => {
        if (!loads) throw new Error('unreachable');
        preferences.unknown = false;
        timeZone.set('Asia/Tokyo');
      }),
    };
    const device = { update: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChosenPreferences, useValue: preferences },
        { provide: DeviceTimeZone, useValue: device },
        { provide: TIME_ZONE, useValue: timeZone },
      ],
    });
    const inTimeZone = TestBed.runInInjectionContext(() => injectInTimeZone());
    const request = vi.fn((zone: string) => of(zone));
    return { inTimeZone, request, preferences, device, timeZone };
  }

  it('is sent with the time zone that applies once it is sent, not when it is built', async () => {
    const { inTimeZone, request, device, timeZone } = setup();

    const sent = inTimeZone(request);
    timeZone.set('America/New_York');

    expect(request).not.toHaveBeenCalled();
    expect(await firstValueFrom(sent)).toBe('America/New_York');
    expect(device.update).toHaveBeenCalledOnce();
  });

  it('waits for the Preferences if they are unknown, so that the chosen time zone applies', async () => {
    const { inTimeZone, request, preferences } = setup({ unknown: true });

    expect(await firstValueFrom(inTimeZone(request))).toBe('Asia/Tokyo');
    expect(preferences.loadIfUnknown).toHaveBeenCalledOnce();
  });

  it("isn't sent if the Preferences still can't be loaded", async () => {
    const { inTimeZone, request } = setup({ unknown: true, loads: false });

    await expect(firstValueFrom(inTimeZone(request))).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
