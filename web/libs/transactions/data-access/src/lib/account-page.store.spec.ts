import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AUTOMATIC_TIME_ZONE,
  ChosenPreferences,
} from '@kontorfish/shared/data-access';
import { AccountPageStore } from './account-page.store';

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
  otherAccount: null,
  recurringTransactionId: null,
};
const rent = {
  ...groceries,
  id: 'r',
  date: '2027-01-01',
  amount: -120000,
  otherAccount: null,
  recurringTransactionId: 'x',
};

describe('AccountPageStore', () => {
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
        AccountPageStore,
      ],
    });
    const store = TestBed.inject(AccountPageStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  /** The page of the Wallet is open. */
  async function setupLoaded() {
    const { store, http } = setup();
    store.load('1');
    TestBed.tick();
    http.expectOne(listUrl).flush({
      account: wallet,
      upcoming: [rent],
      moreUpcoming: null,
      transactions: [groceries],
      moreTransactions: null,
    });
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

    http.expectOne(listUrl).flush({
      account: wallet,
      upcoming: [rent],
      moreUpcoming: null,
      transactions: [groceries],
      moreTransactions: null,
    });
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

  describe('loading more', () => {
    const moreUrl = (after: string) =>
      `${url}/more?after=${encodeURIComponent(after)}`;
    const salary = {
      ...groceries,
      id: 's',
      date: '2026-11-30',
      amount: 2000,
      otherAccount: null,
      recurringTransactionId: 'y',
    };
    const bonus = { ...groceries, id: 'b', date: '2026-11-01', amount: 500 };
    const insurance = { ...rent, id: 'i', date: '2027-02-01' };

    async function setupWithMore() {
      const { store, http } = setup();
      store.load('1');
      TestBed.tick();
      http.expectOne(listUrl).flush({
        account: wallet,
        upcoming: [rent],
        moreUpcoming: 'u1',
        transactions: [groceries],
        moreTransactions: 't1',
      });
      await stable();
      return { store, http };
    }

    it('adds the next part of one section until there are no more', async () => {
      const { store, http } = await setupWithMore();
      expect(store.moreTransactions()).toBe('available');
      expect(store.moreUpcoming()).toBe('available');

      store.loadMore('transactions');
      expect(store.moreTransactions()).toBe('loading');
      http
        .expectOne(moreUrl('t1'))
        .flush({ transactions: [salary], more: 't2' });
      await stable();
      expect(store.transactions()).toEqual([groceries, salary]);
      expect(store.moreTransactions()).toBe('available');

      store.loadMore('transactions');
      http
        .expectOne(moreUrl('t2'))
        .flush({ transactions: [bonus], more: null });
      await stable();
      expect(store.transactions()).toEqual([groceries, salary, bonus]);
      expect(store.moreTransactions()).toBe('none');
      expect(store.upcoming()).toEqual([rent]);
      expect(store.moreUpcoming()).toBe('available');

      store.loadMore('upcoming');
      http
        .expectOne(moreUrl('u1'))
        .flush({ transactions: [insurance], more: null });
      await stable();
      expect(store.upcoming()).toEqual([rent, insurance]);
      expect(store.moreUpcoming()).toBe('none');
    });

    it('has nothing to load if the first part is all', async () => {
      const { store } = await setupLoaded();

      expect(store.moreUpcoming()).toBe('none');
      expect(store.moreTransactions()).toBe('none');
    });

    it('never shows a transaction twice, even one that moved further down', async () => {
      const { store, http } = await setupWithMore();

      store.loadMore('transactions');
      http.expectOne(moreUrl('t1')).flush({
        transactions: [{ ...groceries, date: '2026-11-15' }, salary],
        more: null,
      });
      await stable();

      expect(store.transactions()).toEqual([groceries, salary]);
    });

    it('keeps the list if loading more fails, and can try again', async () => {
      const { store, http } = await setupWithMore();

      store.loadMore('transactions');
      http.expectOne(moreUrl('t1')).error(new ProgressEvent('error'));
      await stable();
      expect(store.status()).toBe('loaded');
      expect(store.transactions()).toEqual([groceries]);
      expect(store.moreTransactions()).toBe('failed');

      store.loadMore('transactions');
      http
        .expectOne(moreUrl('t1'))
        .flush({ transactions: [salary], more: null });
      await stable();
      expect(store.transactions()).toEqual([groceries, salary]);
      expect(store.moreTransactions()).toBe('none');
    });

    it('forgets the parts it added when the list is loaded again', async () => {
      const { store, http } = await setupWithMore();
      store.loadMore('transactions');
      http
        .expectOne(moreUrl('t1'))
        .flush({ transactions: [salary], more: null });
      await stable();

      store.load('1');
      TestBed.tick();
      http.expectOne(listUrl).flush({
        account: wallet,
        upcoming: [],
        moreUpcoming: null,
        transactions: [groceries],
        moreTransactions: 't1',
      });
      await stable();

      expect(store.transactions()).toEqual([groceries]);
      expect(store.moreTransactions()).toBe('available');
    });

    it('drops a part that arrives after the list was loaded again', async () => {
      const { store, http } = await setupWithMore();
      store.loadMore('transactions');
      const part = http.expectOne(moreUrl('t1'));

      store.load('1');
      TestBed.tick();
      http.expectOne(listUrl).flush({
        account: wallet,
        upcoming: [],
        moreUpcoming: null,
        transactions: [groceries],
        moreTransactions: 't1',
      });
      await stable();
      part.flush({ transactions: [salary], more: null });
      await stable();

      expect(store.transactions()).toEqual([groceries]);
      expect(store.moreTransactions()).toBe('available');
    });
  });

  it('never shows what was there before it was loaded again or unloaded', async () => {
    const { store, http } = await setupLoaded();

    store.load('1');
    expect(store.status()).toBe('loading');
    expect(store.account()).toBeUndefined();
    expect(store.upcoming()).toEqual([]);
    expect(store.transactions()).toEqual([]);
    TestBed.tick();
    http.expectOne(listUrl).flush({
      account: wallet,
      upcoming: [rent],
      moreUpcoming: null,
      transactions: [groceries],
      moreTransactions: null,
    });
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
    TestBed.tick();

    http
      .expectOne(
        `${origin}/api/accounts/..%2Fhealth/transactions?timeZone=America/New_York`,
      )
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.status()).toBe('missing');
  });

  it('loads the page again after a save only while it is shown', async () => {
    const { store, http } = await setupLoaded();

    store.loadIfShown();
    expect(store.status()).toBe('loading');
    TestBed.tick();
    http
      .expectOne(listUrl)
      .flush({ account: wallet, upcoming: [], transactions: [] });
    await stable();

    store.unload();
    store.loadIfShown();
    TestBed.tick();
    http.expectNone(listUrl);
  });
});

describe('AccountPageStore against an API that never answers', () => {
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

  it('gives up loading after 5 seconds', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withFetch()), AccountPageStore],
    });
    const store = TestBed.inject(AccountPageStore);
    store.load('1');
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.status()).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('failed');
  });
});
