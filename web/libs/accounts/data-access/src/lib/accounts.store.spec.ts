import {
  HttpErrorResponse,
  provideHttpClient,
  withFetch,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AUTOMATIC_TIME_ZONE,
  ChosenPreferences,
  Preferences,
} from '@kontorfish/shared/data-access';
import { AccountsStore, NewAccount } from './accounts.store';

const url = '/api/accounts';
const accountUrl = (id: string) => `${document.location.origin}${url}/${id}`;
/** The address of the list on the day it is in this time zone. */
const listIn = (timeZone: string) =>
  `${document.location.origin}${url}?timeZone=${timeZone}`;
const loadUrl = listIn('Asia/Tokyo');
const wallet = {
  id: '1',
  name: 'Wallet',
  type: 'cash',
  currency: 'EUR',
  balance: 0,
  projectedBalance: null,
};
const savings: NewAccount = {
  name: 'Savings',
  type: 'savings',
  currency: 'EUR',
  startingBalance: null,
};

describe('AccountsStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup(timeZone = 'Asia/Tokyo') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ChosenPreferences, useValue: { value: { timeZone } } },
        AccountsStore,
      ],
    });
    const store = TestBed.inject(AccountsStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  async function setupLoaded(timeZone = 'Asia/Tokyo') {
    const { store, http } = setup(timeZone);
    store.load();
    TestBed.tick();
    http
      .expectOne(
        ({ url: asked }) => asked === `${document.location.origin}${url}`,
      )
      .flush({ accounts: [wallet] });
    await stable();
    return { store, http };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(HttpTestingController).verify();
  });

  it("is loading until the API has answered with the User's Accounts", async () => {
    const { store, http } = setup();
    store.load();
    TestBed.tick();
    expect(store.status()).toBe('loading');
    expect(store.accounts()).toEqual([]);

    http.expectOne(loadUrl).flush({ accounts: [wallet] });
    await stable();

    expect(store.status()).toBe('loaded');
    expect(store.accounts()).toEqual([wallet]);
  });

  it('says that loading failed instead of showing no Accounts, and recovers on a retry', async () => {
    const { store, http } = setup();
    store.load();
    TestBed.tick();
    http
      .expectOne(loadUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await stable();
    expect(store.status()).toBe('failed');

    store.load();
    TestBed.tick();
    expect(store.status()).toBe('loading');
    http.expectOne(loadUrl).flush({ accounts: [wallet] });
    await stable();

    expect(store.status()).toBe('loaded');
  });

  it('never shows the list from before it was loaded again or unloaded', async () => {
    const { store, http } = await setupLoaded();

    store.load();
    expect(store.status()).toBe('loading');
    expect(store.accounts()).toEqual([]);
    TestBed.tick();
    http.expectOne(loadUrl).flush({ accounts: [] });
    await stable();
    expect(store.accounts()).toEqual([]);

    store.load();
    TestBed.tick();
    http.expectOne(loadUrl).flush({ accounts: [wallet] });
    await stable();
    store.unload();
    expect(store.status()).toBe('loading');
    expect(store.accounts()).toEqual([]);
  });

  it('loads an open list again when the time zone changes, which can change the balances', async () => {
    const device = signal('Pacific/Kiritimati');
    TestBed.overrideProvider(AUTOMATIC_TIME_ZONE, { useValue: device });
    const { store, http } = setup('automatic');
    store.load();
    TestBed.tick();
    http
      .expectOne(listIn('Pacific/Kiritimati'))
      .flush({ accounts: [{ ...wallet, balance: 500 }] });
    await stable();

    device.set('Pacific/Midway');
    TestBed.tick();
    expect(store.accounts()).toEqual([]);
    const upcoming = { ...wallet, projectedBalance: 500 };
    http.expectOne(listIn('Pacific/Midway')).flush({ accounts: [upcoming] });
    await stable();

    expect(store.accounts()).toEqual([upcoming]);
  });

  it('drops a list requested before a save, which lacks the new Account', async () => {
    const { store, http } = setup();
    store.load();
    TestBed.tick();
    const before = http.expectOne(loadUrl);

    const created = store.create(savings);
    http.expectOne({ method: 'POST', url }).flush({ id: '1' });
    await created;
    TestBed.tick();

    expect(before.cancelled).toBe(true);
    http
      .expectOne({ method: 'GET', url: loadUrl })
      .flush({ accounts: [wallet] });
    await stable();
    expect(store.accounts()).toEqual([wallet]);
  });

  it("doesn't load the list after a save while no page shows it", async () => {
    const { store, http } = setup();

    const created = store.create(savings);
    http.expectOne({ method: 'POST', url }).flush({ id: '1' });
    expect(await created).toBe(true);
    TestBed.tick();

    http.expectNone({ method: 'GET', url: loadUrl });
  });

  it.each([
    ['no response', 0],
    ['an unreadable one', 200],
    ["a proxy's error for a lost one", 502],
    ["a proxy's error for a late one", 504],
  ])(
    'says that the Account may have been saved after %s, and loads the list again',
    async (_, status) => {
      const { store, http } = await setupLoaded();

      const created = store.create(savings);
      const request = http.expectOne({ method: 'POST', url });
      request.error(new ProgressEvent('error'), { status, statusText: '-' });

      expect(await created).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
      expect(store.status()).toBe('loading');
      TestBed.tick();
      http
        .expectOne({ method: 'GET', url: loadUrl })
        .flush({ accounts: [wallet] });
      await stable();
    },
  );

  it('creates an Account and then loads the list again, without showing the old one', async () => {
    const { store, http } = await setupLoaded();

    const created = store.create(savings);
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual(savings);
    request.flush({ id: '2' }, { status: 201, statusText: 'Created' });

    expect(await created).toBe(true);
    expect(store.saving()).toBe(false);
    expect(store.status()).toBe('loading');
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: loadUrl })
      .flush({ accounts: [{ ...wallet, id: '2', name: 'Savings' }, wallet] });
    await stable();
    expect(store.accounts().map(({ name }) => name)).toEqual([
      'Savings',
      'Wallet',
    ]);
  });

  it.each([
    ['the chosen time zone', 'America/New_York', 'America/New_York'],
    ["one this browser doesn't know", 'Mars/Olympus_Mons', 'Mars/Olympus_Mons'],
    ["the device's if it is automatic", 'automatic', 'Pacific/Kiritimati'],
  ])('sends with a starting balance %s', async (_, chosen, timeZone) => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'Pacific/Kiritimati',
    });
    const { store, http } = await setupLoaded(chosen);

    const created = store.create({ ...savings, startingBalance: -1250 });

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      ...savings,
      startingBalance: { amount: -1250, timeZone },
    });
    request.flush(null, { status: 500, statusText: '-' });
    await created;
  });

  it('sends the time zone the device is set to by then with a starting balance', async () => {
    const { store, http } = await setupLoaded('automatic');
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'Pacific/Kiritimati',
    });

    const created = store.create({ ...savings, startingBalance: -1250 });

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body.startingBalance.timeZone).toBe(
      'Pacific/Kiritimati',
    );
    request.flush({ id: '1' });
    await created;
    TestBed.tick();
    http.expectOne(listIn('Pacific/Kiritimati')).flush({ accounts: [wallet] });
  });

  describe("if the User's Preferences couldn't be loaded", () => {
    const withBalance = { ...savings, startingBalance: -1250 };
    const unreachable = () =>
      Promise.reject(new HttpErrorResponse({ status: 0 }));

    async function setupFailed(loadAgain: () => Promise<Preferences>) {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          AccountsStore,
        ],
      });
      const load = vi.fn(loadAgain).mockImplementationOnce(unreachable);
      await TestBed.inject(ChosenPreferences).load(load);
      const store = TestBed.inject(AccountsStore);
      TestBed.tick();
      return { store, http: TestBed.inject(HttpTestingController), load };
    }

    it('loads them again and sends the chosen time zone with a starting balance', async () => {
      const { store, http, load } = await setupFailed(async () => ({
        language: 'automatic',
        numberFormat: 'automatic',
        currencyPosition: 'automatic',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
        firstDayOfWeek: 'monday',
        timeZone: 'America/New_York',
      }));

      for (const _ of [1, 2]) {
        const created = store.create(withBalance);
        expect(store.saving()).toBe(true);
        await vi.waitFor(() => {
          const request = http.expectOne({ method: 'POST', url });
          expect(request.request.body.startingBalance).toEqual({
            amount: -1250,
            timeZone: 'America/New_York',
          });
          request.flush({ id: '1' });
        });
        expect(await created).toBe(true);
      }
      expect(load).toHaveBeenCalledTimes(2);
    });

    it("doesn't create an Account with a starting balance if that fails too", async () => {
      const { store, http } = await setupFailed(unreachable);

      expect(await store.create(withBalance)).toBe(false);

      http.expectNone({ method: 'POST', url });
      expect(store.saving()).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'notSaved' }]);
    });

    it('creates an Account without a starting balance, which needs no time zone', async () => {
      const { store, http, load } = await setupFailed(unreachable);

      const created = store.create(savings);
      http.expectOne({ method: 'POST', url }).flush({ id: '1' });

      expect(await created).toBe(true);
      expect(load).toHaveBeenCalledOnce();
    });
  });

  it("shows the API's reasons for rejecting an Account until the next attempt", async () => {
    const { store, http } = await setupLoaded();

    const rejected = store.create({ ...savings, name: '' });
    http.expectOne(url).flush(
      {
        errors: [
          {
            pointer: '#/name',
            code: 'name.tooLong',
            params: { max: 100 },
            detail: 'The name can have at most 100 characters.',
          },
          {
            pointer: '#/startingBalance/timeZone',
            code: 'timeZone.unknown',
            params: {},
            detail: "The time zone isn't known.",
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(await rejected).toBe(false);
    expect(store.saving()).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'invalidInput', code: 'name.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'timeZone.unknown', params: {} },
    ]);

    const failed = store.create(savings);
    expect(store.errors()).toEqual([]);
    http
      .expectOne(url)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notSaved' }]);

    store.clearErrors();
    expect(store.errors()).toEqual([]);
  });

  it.each([
    ['no body', null],
    ['no list of errors', { title: 'Bad Request', status: 400 }],
    ['an empty list', { errors: [] }],
    ['something else', '<h1>Bad Request</h1>'],
  ])(
    'says that the input was rejected if the API explains it with %s',
    async (_, body) => {
      const { store, http } = await setupLoaded();

      const rejected = store.create(savings);
      http
        .expectOne(url)
        .flush(body, { status: 400, statusText: 'Bad Request' });

      expect(await rejected).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'invalidInput' }]);
    },
  );

  describe('editing an Account', () => {
    const visa = { id: '2', name: 'Visa', type: 'creditCard', currency: 'EUR' };

    /** The form of the Wallet is open. */
    async function setupOpened() {
      const { store, http } = await setupLoaded();
      store.open('1');
      TestBed.tick();
      http.expectOne(accountUrl('1')).flush(wallet);
      await stable();
      return { store, http };
    }

    it('loads the Account that is opened, without showing the one opened before', async () => {
      const { store, http } = await setupOpened();
      expect(store.openedStatus()).toBe('loaded');
      expect(store.opened()).toEqual(wallet);

      store.open('2');
      expect(store.openedStatus()).toBe('loading');
      expect(store.opened()).toBeUndefined();
      TestBed.tick();
      http.expectOne(accountUrl('2')).flush(visa);
      await stable();

      expect(store.opened()).toEqual(visa);
    });

    it('loads the Account again when it is opened again', async () => {
      const { store, http } = await setupOpened();

      store.open('1');
      expect(store.openedStatus()).toBe('loading');
      expect(store.opened()).toBeUndefined();
      TestBed.tick();
      http.expectOne(accountUrl('1')).flush({ ...wallet, name: 'Purse' });
      await stable();

      expect(store.opened()?.name).toBe('Purse');
    });

    it('drops an answer from before the Account was opened again', async () => {
      const { store, http } = await setupLoaded();
      store.open('1');
      TestBed.tick();
      const before = http.expectOne(accountUrl('1'));

      store.open('1');
      TestBed.tick();

      expect(before.cancelled).toBe(true);
      http.expectOne(accountUrl('1')).flush({ ...wallet, name: 'Purse' });
      await stable();
      expect(store.opened()?.name).toBe('Purse');
    });

    it("tells an Account that doesn't exist apart from one that couldn't be loaded", async () => {
      const { store, http } = await setupLoaded();

      store.open('1');
      TestBed.tick();
      http
        .expectOne(accountUrl('1'))
        .flush(null, { status: 404, statusText: 'Not Found' });
      await stable();
      expect(store.openedStatus()).toBe('missing');

      store.open('1');
      TestBed.tick();
      http.expectOne(accountUrl('1')).error(new ProgressEvent('error'));
      await stable();
      expect(store.openedStatus()).toBe('failed');
    });

    it('asks only for an Account, whatever the address of the page contains', async () => {
      const { store, http } = await setupLoaded();

      store.open('../health');
      TestBed.tick();

      http
        .expectOne(accountUrl('..%2Fhealth'))
        .flush(null, { status: 404, statusText: 'Not Found' });
      await stable();
      expect(store.openedStatus()).toBe('missing');
    });

    it('saves the name and type and then loads the list again', async () => {
      const { store, http } = await setupOpened();

      const saved = store.edit('1', {
        name: 'Purse',
        type: 'other',
        version: 7,
      });
      expect(store.saving()).toBe(true);
      const request = http.expectOne({ method: 'PUT', url: `${url}/1` });
      expect(request.request.body).toEqual({
        name: 'Purse',
        type: 'other',
        version: 7,
      });
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(await saved).toBe(true);
      expect(store.saving()).toBe(false);
      expect(store.status()).toBe('loading');
      TestBed.tick();
      http.expectOne({ method: 'GET', url: loadUrl }).flush({ accounts: [] });
      await stable();
    });

    it.each([
      ['has changed since it was opened', 409, 'outdated'],
      ["doesn't exist any more", 404, 'missing'],
    ])('says that the Account %s', async (_, status, reason) => {
      const { store, http } = await setupOpened();

      const saved = store.edit('1', {
        name: 'Purse',
        type: 'other',
        version: 7,
      });
      http
        .expectOne({ method: 'PUT', url: `${url}/1` })
        .flush(null, { status, statusText: '-' });

      expect(await saved).toBe(false);
      expect(store.errors()).toEqual([{ reason }]);
    });

    it("doesn't blame the Account opened since for an earlier one that couldn't be saved", async () => {
      const { store, http } = await setupOpened();
      const failed = store.edit('1', {
        name: '',
        type: 'cash',
        version: 7,
      });

      store.open('2');
      TestBed.tick();
      http.expectOne(accountUrl('2')).flush(visa);
      http
        .expectOne({ method: 'PUT', url: `${url}/1` })
        .flush(null, { status: 500, statusText: '-' });

      expect(await failed).toBe(false);
      expect(store.errors()).toEqual([]);
      await stable();
    });
  });
});

describe('AccountsStore against an API that never answers', () => {
  // The timeouts live in Angular's fetch backend, so these tests go through fetch itself.
  const hangingFetch = (_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) =>
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason),
      ),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(hangingFetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives up loading after 5 seconds and saving after 10', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withFetch()), AccountsStore],
    });
    const store = TestBed.inject(AccountsStore);
    store.load();
    TestBed.tick();
    const created = store.create(savings);

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.status()).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('failed');

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.saving()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await created).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
  });
});
