import { DOCUMENT, isPlatformServer } from '@angular/common';
import {
  ApplicationRef,
  computed,
  DestroyRef,
  inject,
  Injectable,
  InjectionToken,
  makeStateKey,
  PLATFORM_ID,
  REQUEST,
  Signal,
  signal,
  TransferState,
  WritableSignal,
} from '@angular/core';
import { ChosenPreferences } from './preferences';

const cookieName = 'kontorfish-time-zone';
// The longest that browsers keep a cookie. Every page load starts it anew.
const cookieMaxAgeSeconds = 400 * 24 * 60 * 60;
const checkIntervalMs = 30_000;

const renderedTimeZoneKey = makeStateKey<string>('deviceTimeZone');

/**
 * The IANA name of the time zone that applies, such as `Europe/Berlin`: the one the User has chosen, even if this
 * browser doesn't know it, otherwise `AUTOMATIC_TIME_ZONE`. It decides which day "today" is. A resource that reads it
 * for its request loads again when the time zone changes.
 */
export const TIME_ZONE = new InjectionToken<Signal<string>>('TIME_ZONE', {
  providedIn: 'root',
  factory: () => {
    const automatic = inject(AUTOMATIC_TIME_ZONE);
    const preferences = inject(ChosenPreferences);
    return computed(() => {
      const chosen = preferences.value.timeZone;
      return chosen === 'automatic' ? automatic() : chosen;
    });
  },
});

/** What "Automatic" results in: the time zone of the device, see `DeviceTimeZone`. */
export const AUTOMATIC_TIME_ZONE = new InjectionToken<Signal<string>>(
  'AUTOMATIC_TIME_ZONE',
  {
    providedIn: 'root',
    factory: () => inject(DeviceTimeZone).current,
  },
);

/**
 * The browser keeps the device's time zone in a cookie, from which the server learns it, or uses UTC. The server hands
 * its result to the browser with the page, so both show the same until the app has taken the page over.
 */
@Injectable({ providedIn: 'root' })
export class DeviceTimeZone {
  private readonly document = inject(DOCUMENT);
  private readonly timeZone: WritableSignal<string>;
  readonly current: Signal<string>;

  constructor() {
    const transferState = inject(TransferState);
    const request = inject(REQUEST, { optional: true });
    // While building, the server has no request.
    if (request || isPlatformServer(inject(PLATFORM_ID))) {
      this.timeZone = signal(fromCookie(request));
      transferState.set(renderedTimeZoneKey, this.timeZone());
    } else {
      const device = deviceTimeZone();
      this.timeZone = signal(transferState.get(renderedTimeZoneKey, device));
      this.keep(device);
      this.followDevice();
    }
    this.current = this.timeZone.asReadonly();
  }

  /** Only for the browser. For saving something that must not depend on a time zone the device has just left. */
  update(): void {
    const device = deviceTimeZone();
    if (device === this.timeZone()) return;
    this.timeZone.set(device);
    this.keep(device);
  }

  private followDevice(): void {
    const update = () => this.update();
    void inject(ApplicationRef).whenStable().then(update);
    // Browsers don't tell when the device's time zone changes.
    const interval = setInterval(update, checkIntervalMs);
    this.document.addEventListener('visibilitychange', update);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(interval);
      this.document.removeEventListener('visibilitychange', update);
    });
  }

  private keep(timeZone: string): void {
    // Not `Secure`: over plain HTTP, the browser could then no longer replace a cookie set over HTTPS.
    this.document.cookie = `${cookieName}=${encodeURIComponent(timeZone)}; path=/; max-age=${cookieMaxAgeSeconds}; samesite=lax`;
  }
}

function deviceTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The cookie can contain anything, so only the name of a time zone is accepted. */
function fromCookie(request: Request | null): string {
  const value = (request?.headers.get('cookie') ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  try {
    const timeZone = decodeURIComponent(value ?? '');
    return isTimeZoneName(timeZone) ? timeZone : 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Whether the API knows the name too, as far as Node can tell: an IANA name, in its own case, which Node resolves. Node
 * also resolves offsets, abbreviations such as `PST` and names such as `SystemV/EST5`, which IANA doesn't have. Throws
 * for most names that Node doesn't know.
 */
function isTimeZoneName(name: string): boolean {
  if (!ianaAreas.has(name.split('/')[0]) && !ianaZonesWithoutArea.has(name)) {
    return false;
  }
  const resolved = new Intl.DateTimeFormat('en', {
    timeZone: name,
  }).resolvedOptions().timeZone;
  const otherCase =
    resolved !== name && resolved.toLowerCase() === name.toLowerCase();
  return !otherCase;
}

/** The folders of IANA's time zones, including those of older names such as `US/Eastern`. */
const ianaAreas = new Set([
  'Africa',
  'America',
  'Antarctica',
  'Arctic',
  'Asia',
  'Atlantic',
  'Australia',
  'Brazil',
  'Canada',
  'Chile',
  'Etc',
  'Europe',
  'Indian',
  'Mexico',
  'Pacific',
  'US',
]);

/** IANA's names without a folder, most of them older names that it keeps as links. */
const ianaZonesWithoutArea = new Set([
  'CET',
  'CST6CDT',
  'Cuba',
  'EET',
  'EST',
  'EST5EDT',
  'Egypt',
  'Eire',
  'GB',
  'GB-Eire',
  'GMT',
  'GMT+0',
  'GMT-0',
  'GMT0',
  'Greenwich',
  'HST',
  'Hongkong',
  'Iceland',
  'Iran',
  'Israel',
  'Jamaica',
  'Japan',
  'Kwajalein',
  'Libya',
  'MET',
  'MST',
  'MST7MDT',
  'NZ',
  'NZ-CHAT',
  'Navajo',
  'PRC',
  'PST8PDT',
  'Poland',
  'Portugal',
  'ROC',
  'ROK',
  'Singapore',
  'Turkey',
  'UCT',
  'UTC',
  'Universal',
  'W-SU',
  'WET',
  'Zulu',
]);
