import { ApplicationRef, REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences } from './preferences';
import { AUTOMATIC_TIME_ZONE, DeviceTimeZone, TIME_ZONE } from './time-zone';

/** Renders a page on the server for a browser that sends this Cookie header. */
function render(cookie?: string, chosen = 'automatic') {
  const headers = new Map(cookie === undefined ? [] : [['cookie', cookie]]);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: REQUEST, useValue: { headers } },
      {
        provide: ChosenPreferences,
        useValue: { value: { timeZone: chosen } },
      },
    ],
  });
  return {
    applied: TestBed.inject(TIME_ZONE)(),
    automatic: TestBed.inject(AUTOMATIC_TIME_ZONE)(),
    transferState: TestBed.inject(TransferState),
  };
}

describe('the time zone of a page rendered on the server', () => {
  it.each([
    ['kontorfish-time-zone=Pacific%2FKiritimati', 'Pacific/Kiritimati'],
    ['a=1; kontorfish-time-zone=Etc%2FGMT%2B5; b=2', 'Etc/GMT+5'],
    // Names that Node itself resolves to another one.
    ['kontorfish-time-zone=Asia%2FCalcutta', 'Asia/Calcutta'],
    ['kontorfish-time-zone=Asia%2FKolkata', 'Asia/Kolkata'],
    // Older IANA names, which the API knows too.
    ['kontorfish-time-zone=US%2FEastern', 'US/Eastern'],
    ['kontorfish-time-zone=GB', 'GB'],
    ['kontorfish-time-zone=EST5EDT', 'EST5EDT'],
    ['kontorfish-time-zone=UTC', 'UTC'],
  ])("is the device's for the cookies %s", (cookie, timeZone) => {
    expect(render(cookie)).toMatchObject({
      applied: timeZone,
      automatic: timeZone,
    });
  });

  it('is the chosen one, whatever the cookie says', () => {
    const cookie = 'kontorfish-time-zone=Pacific%2FKiritimati';

    expect(render(cookie, 'Asia/Tokyo')).toMatchObject({
      applied: 'Asia/Tokyo',
      automatic: 'Pacific/Kiritimati',
    });
  });

  it.each([
    ['no cookies', undefined],
    ['only others', 'session=1; my-kontorfish-time-zone=Asia%2FTokyo'],
    ['an empty one', 'kontorfish-time-zone='],
    ['an unknown name', 'kontorfish-time-zone=Mars%2FOlympus_Mons'],
    ['a name in the wrong case', 'kontorfish-time-zone=asia%2Ftokyo'],
    ['an offset', 'kontorfish-time-zone=%2B05%3A00'],
    ['a broken encoding', 'kontorfish-time-zone=%E0%A4%A'],
    ['markup', 'kontorfish-time-zone=%3Cscript%3E'],
    // Node knows these, but they aren't IANA names, so the API doesn't.
    ['an abbreviation', 'kontorfish-time-zone=PST'],
    ['an old Java name', 'kontorfish-time-zone=IST'],
    ['a System V name', 'kontorfish-time-zone=SystemV%2FEST5'],
    ['an IANA name that is no time zone', 'kontorfish-time-zone=Factory'],
  ])('is UTC for %s', (_, cookie) => {
    expect(render(cookie)).toMatchObject({ applied: 'UTC', automatic: 'UTC' });
  });
});

describe('the time zone in the browser', () => {
  let device: string;

  beforeEach(() => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(
      Intl.DateTimeFormat.prototype,
      'resolvedOptions',
    ).mockImplementation(() => ({ ...options, timeZone: device }));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.cookie = 'kontorfish-time-zone=; max-age=0; path=/';
  });

  /** Starts the app on a device in this time zone, with the page that the server rendered for the cookie. */
  function start(timeZone: string, cookie?: string) {
    device = cookie ? decodeURIComponent(cookie) : timeZone;
    const { transferState } = render(
      cookie && `kontorfish-time-zone=${cookie}`,
    );
    device = timeZone;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: TransferState, useValue: transferState }],
    });
    return TestBed.inject(TIME_ZONE);
  }
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  it('is kept in the cookie from the start', () => {
    start('Pacific/Kiritimati');

    expect(document.cookie).toContain(
      'kontorfish-time-zone=Pacific%2FKiritimati',
    );
  });

  it("is the rendered page's until the app has taken the page over, then the device's", async () => {
    const timeZone = start('Pacific/Midway', 'Pacific%2FKiritimati');
    expect(timeZone()).toBe('Pacific/Kiritimati');

    await stable();

    expect(timeZone()).toBe('Pacific/Midway');
  });

  it.each([
    [
      'the page is shown again',
      () => document.dispatchEvent(new Event('visibilitychange')),
    ],
    ['some time has passed', () => vi.advanceTimersByTime(30_000)],
    [
      'the latest one is asked for',
      () => TestBed.inject(DeviceTimeZone).update(),
    ],
  ])('follows the device once %s, as does the cookie', async (_, happen) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const timeZone = start('Pacific/Kiritimati', 'Pacific%2FKiritimati');
    await stable();
    device = 'Pacific/Midway';

    happen();

    expect(timeZone()).toBe('Pacific/Midway');
    expect(document.cookie).toContain('kontorfish-time-zone=Pacific%2FMidway');
  });
});
