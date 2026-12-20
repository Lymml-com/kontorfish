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
import { NewTransaction, TransactionsStore } from './transactions.store';

const url = '/api/accounts/1/transactions';
const origin = document.location.origin;
/** The address of the list on the day it is in this time zone. */
const listIn = (timeZone: string) => `${origin}${url}?timeZone=${timeZone}`;
const listUrl = listIn('America/New_York');
const wallet = {
  id: '1',
  name: 'Wallet',
  currency: 'EUR',
  balance: -1250,
  projectedBalance: -121250,
};
const groceries = {
  id: 'a',
  type: 'ordinary',
  date: '2026-12-01',
  amount: -1250,
  title: 'Groceries',
  payee: null,
};
const rent = { ...groceries, id: 'r', date: '2027-01-01', amount: -120000 };
const coffee: NewTransaction = {
  amount: -350,
  date: '2026-12-02',
  title: 'Coffee',
  payee: 'Corner shop',
  description: null,
};

describe('TransactionsStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup(timeZone = 'America/New_York') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ChosenPreferences,
          useValue: { value: { timeZone } },
        },
        TransactionsStore,
      ],
    });
    const store = TestBed.inject(TransactionsStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  /** The page of the Wallet is open. */
  async function setupLoaded() {
    const { store, http } = setup();
    store.load('1');
    TestBed.tick();
    http
      .expectOne(listUrl)
      .flush({ account: wallet, upcoming: [rent], transactions: [groceries] });
    await stable();
    return { store, http };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(HttpTestingController).verify();
  });

  it('is loading until the API has answered with the Account and its transactions', async () => {
    const { store, http } = setup();
    store.load('1');
    TestBed.tick();
    expect(store.status()).toBe('loading');
    expect(store.account()).toBeUndefined();
    expect(store.upcoming()).toEqual([]);
    expect(store.transactions()).toEqual([]);

    http
      .expectOne(listUrl)
      .flush({ account: wallet, upcoming: [rent], transactions: [groceries] });
    await stable();

    expect(store.status()).toBe('loaded');
    expect(store.account()).toEqual(wallet);
    expect(store.upcoming()).toEqual([rent]);
    expect(store.transactions()).toEqual([groceries]);
  });

  it("tells an Account that doesn't exist apart from one that couldn't be loaded, and recovers on a retry", async () => {
    const { store, http } = setup();

    store.load('1');
    TestBed.tick();
    http
      .expectOne(listUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.status()).toBe('missing');

    store.load('1');
    TestBed.tick();
    http.expectOne(listUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.status()).toBe('failed');

    store.load('1');
    TestBed.tick();
    http
      .expectOne(listUrl)
      .flush({ account: wallet, upcoming: [], transactions: [] });
    await stable();
    expect(store.status()).toBe('loaded');
  });

  it('never shows what was there before it was loaded again or unloaded', async () => {
    const { store, http } = await setupLoaded();

    store.load('1');
    expect(store.status()).toBe('loading');
    expect(store.account()).toBeUndefined();
    expect(store.upcoming()).toEqual([]);
    expect(store.transactions()).toEqual([]);
    TestBed.tick();
    http
      .expectOne(listUrl)
      .flush({ account: wallet, upcoming: [rent], transactions: [groceries] });
    await stable();

    store.unload();
    expect(store.status()).toBe('loading');
    expect(store.account()).toBeUndefined();
    expect(store.upcoming()).toEqual([]);
    expect(store.transactions()).toEqual([]);
  });

  it('loads an open page again when the time zone changes, which can change what counts', async () => {
    const device = signal('Pacific/Kiritimati');
    TestBed.overrideProvider(AUTOMATIC_TIME_ZONE, { useValue: device });
    const { store, http } = setup('automatic');
    store.load('1');
    TestBed.tick();
    http
      .expectOne(listIn('Pacific/Kiritimati'))
      .flush({ account: wallet, upcoming: [], transactions: [rent] });
    await stable();

    // The sign has to arrive as one: a plain + would be read as a space.
    device.set('Etc/GMT+5');
    TestBed.tick();
    expect(store.status()).toBe('loading');
    http
      .expectOne(listIn('Etc/GMT%2B5'))
      .flush({ account: wallet, upcoming: [rent], transactions: [] });
    await stable();

    expect(store.upcoming()).toEqual([rent]);
    expect(store.transactions()).toEqual([]);
  });

  it('asks only for an Account, whatever the address of the page contains', async () => {
    const { store, http } = setup();

    store.load('../health');
    store.openForm('../health');
    TestBed.tick();

    for (const path of [
      '..%2Fhealth/transactions?timeZone=America/New_York',
      '..%2Fhealth',
    ]) {
      http
        .expectOne(`${origin}/api/accounts/${path}`)
        .flush(null, { status: 404, statusText: 'Not Found' });
    }
    await stable();
    expect(store.status()).toBe('missing');
    expect(store.formStatus()).toBe('missing');
  });

  it("loads the form's Account each time, without the one before", async () => {
    const { store, http } = setup();
    const formUrl = `${origin}/api/accounts/1`;
    store.openForm('1');
    TestBed.tick();
    http.expectOne(formUrl).flush(wallet);
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.formAccount()).toEqual(wallet);

    store.openForm('1');
    expect(store.formStatus()).toBe('loading');
    expect(store.formAccount()).toBeUndefined();
    TestBed.tick();
    http.expectOne(formUrl).flush({ ...wallet, name: 'Purse' });
    await stable();
    expect(store.formAccount()?.name).toBe('Purse');
  });

  it("records a transaction with the User's time zone, and loads an open list again", async () => {
    const { store, http } = await setupLoaded();

    const recorded = store.record('1', coffee);
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      ...coffee,
      timeZone: 'America/New_York',
    });
    request.flush({ id: 'b' }, { status: 201, statusText: 'Created' });

    expect(await recorded).toBe(true);
    expect(store.saving()).toBe(false);
    expect(store.status()).toBe('loading');
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, upcoming: [], transactions: [] });
    await stable();
  });

  it('sends the time zone the device is set to by then if it is automatic', async () => {
    const { store, http } = setup('automatic');
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'Pacific/Kiritimati',
    });

    const recorded = store.record('1', coffee);

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body.timeZone).toBe('Pacific/Kiritimati');
    request.flush({ id: 'b' });
    await recorded;
  });

  it('loads no list after saving while no page shows one', async () => {
    const { store, http } = await setupLoaded();
    store.unload();

    const recorded = store.record('1', coffee);
    http.expectOne({ method: 'POST', url }).flush({ id: 'b' });
    expect(await recorded).toBe(true);
    TestBed.tick();

    http.expectNone({ method: 'GET', url: listUrl });
  });

  it("shows the API's reasons for rejecting a transaction until the next attempt", async () => {
    const { store, http } = setup();

    const rejected = store.record('1', { ...coffee, title: '' });
    http.expectOne(url).flush(
      {
        errors: [{ pointer: '#/title', code: 'title.missing', params: {} }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(await rejected).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'invalidInput', code: 'title.missing', params: {} },
    ]);

    const failed = store.record('1', coffee);
    expect(store.errors()).toEqual([]);
    http
      .expectOne(url)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notSaved' }]);
  });

  it('says that the transaction may have been saved if no answer comes, and loads an open list again', async () => {
    const { store, http } = await setupLoaded();

    const recorded = store.record('1', coffee);
    http
      .expectOne({ method: 'POST', url })
      .error(new ProgressEvent('error'), { status: 0, statusText: '-' });

    expect(await recorded).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, upcoming: [rent], transactions: [groceries] });
    await stable();
  });

  it("doesn't show in a form opened since why an earlier transaction failed", async () => {
    const { store, http } = setup();
    const failed = store.record('1', coffee);

    store.openForm('1');
    TestBed.tick();
    http.expectOne(`${origin}/api/accounts/1`).flush(wallet);
    http.expectOne(url).flush(null, { status: 500, statusText: '-' });

    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([]);
    await stable();
  });
});

describe("TransactionsStore, if the User's Preferences couldn't be loaded", () => {
  const unreachable = () =>
    Promise.reject(new HttpErrorResponse({ status: 0 }));

  async function setupFailed(loadAgain: () => Promise<Preferences>) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TransactionsStore,
      ],
    });
    const load = vi.fn(loadAgain).mockImplementationOnce(unreachable);
    await TestBed.inject(ChosenPreferences).load(load);
    const store = TestBed.inject(TransactionsStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  it('loads them again before it sends the chosen time zone', async () => {
    const { store, http } = await setupFailed(async () => ({
      language: 'automatic',
      numberFormat: 'automatic',
      currencyPosition: 'automatic',
      currencyDisplay: 'automatic',
      dateFormat: 'automatic',
      timeZone: 'America/New_York',
    }));

    const recorded = store.record('1', coffee);
    await vi.waitFor(() => {
      const request = http.expectOne({ method: 'POST', url });
      expect(request.request.body.timeZone).toBe('America/New_York');
      request.flush({ id: 'b' });
    });

    expect(await recorded).toBe(true);
  });

  it('saves nothing if that fails too', async () => {
    const { store, http } = await setupFailed(unreachable);

    expect(await store.record('1', coffee)).toBe(false);

    http.expectNone({ method: 'POST', url });
    expect(store.errors()).toEqual([{ reason: 'notSaved' }]);
  });
});

describe('TransactionsStore against an API that never answers', () => {
  // The timeouts live in Angular's fetch backend, so this test goes through fetch itself.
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
      providers: [provideHttpClient(withFetch()), TransactionsStore],
    });
    const store = TestBed.inject(TransactionsStore);
    store.load('1');
    store.openForm('1');
    TestBed.tick();
    const recorded = store.record('1', coffee);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(store.status()).toBe('failed');
    expect(store.formStatus()).toBe('failed');

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.saving()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await recorded).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
  });
});
