import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PreferencesStore } from './preferences.store';

const url = '/api/preferences';
const loadUrl = `${document.location.origin}${url}`;

const choosing = (language: 'automatic' | 'en' | 'de') => ({
  language,
  numberFormat: 'pointComma' as const,
  currencyPosition: 'after' as const,
  currencyDisplay: 'code' as const,
  dateFormat: 'yearMonthDay' as const,
  timeZone: 'Europe/Berlin',
  firstDayOfWeek: 'saturday' as const,
});

describe('PreferencesStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        PreferencesStore,
      ],
    });
    const store = TestBed.inject(PreferencesStore);
    store.open();
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads what the User has chosen, and anew when the page is opened again', async () => {
    const { store, http } = setup();
    expect(store.status()).toBe('loading');
    http.expectOne(loadUrl).flush(choosing('de'));
    await stable();
    expect(store.status()).toBe('loaded');
    expect(store.preferences()).toEqual(choosing('de'));

    store.open();
    TestBed.tick();
    expect(store.status()).toBe('loading');
    expect(store.preferences()).toBeUndefined();
    http.expectOne(loadUrl).flush(choosing('en'));
    await stable();
    expect(store.preferences()).toEqual(choosing('en'));
  });

  it('says when loading failed, and recovers on a retry', async () => {
    const { store, http } = setup();
    http.expectOne(loadUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.status()).toBe('failed');

    store.load();
    TestBed.tick();
    http.expectOne(loadUrl).flush(choosing('automatic'));
    await stable();
    expect(store.status()).toBe('loaded');
  });

  it('says when saving failed, until the next attempt', async () => {
    const { store, http } = setup();
    http.expectOne(loadUrl).flush(choosing('automatic'));
    await stable();

    const failed = store.save(choosing('de'));
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'PUT', url });
    expect(request.request.body).toEqual(choosing('de'));
    request.error(new ProgressEvent('error'));
    expect(await failed).toBe(false);
    expect(store.saving()).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notSaved' }]);

    const saved = store.save(choosing('de'));
    expect(store.errors()).toEqual([]);
    http.expectOne({ method: 'PUT', url }).flush(null);
    expect(await saved).toBe(true);
    expect(store.saving()).toBe(false);
  });

  it("shows the API's reasons for rejecting them until the page is opened again", async () => {
    const { store, http } = setup();
    http.expectOne(loadUrl).flush(choosing('automatic'));
    await stable();

    const rejected = store.save({ ...choosing('de'), timeZone: 'Rome' });
    const error = {
      pointer: '#/timeZone',
      code: 'timeZone.unknown',
      params: {},
      detail: 'Only for developers.',
    };
    http
      .expectOne({ method: 'PUT', url })
      .flush({ errors: [error] }, { status: 400, statusText: 'Bad Request' });

    expect(await rejected).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'invalidInput', code: 'timeZone.unknown', params: {} },
    ]);

    store.open();
    expect(store.errors()).toEqual([]);
    TestBed.tick();
    http.expectOne(loadUrl).flush(choosing('automatic'));
    await stable();
  });
});
