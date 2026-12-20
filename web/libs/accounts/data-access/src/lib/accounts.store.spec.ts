import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccountsStore, NewAccount } from './accounts.store';

const url = '/api/accounts';
const wallet = {
  id: '1',
  name: 'Wallet',
  type: 'cash',
  currency: 'EUR',
  balance: 0,
};
const savings: NewAccount = {
  name: 'Savings',
  type: 'savings',
  currency: 'EUR',
  startingBalance: null,
};
const notSaved =
  "Your Account couldn't be saved. Check your connection and try again.";

describe('AccountsStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AccountsStore,
      ],
    });
    const store = TestBed.inject(AccountsStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  async function setupLoaded() {
    const { store, http } = setup();
    http.expectOne(url).flush({ accounts: [wallet] });
    await stable();
    return { store, http };
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it("is loading until the API has answered with the User's Accounts", async () => {
    const { store, http } = setup();
    expect(store.status()).toBe('loading');
    expect(store.accounts()).toEqual([]);

    http.expectOne(url).flush({ accounts: [wallet] });
    await stable();

    expect(store.status()).toBe('loaded');
    expect(store.accounts()).toEqual([wallet]);
  });

  it('says that loading failed instead of showing no Accounts, and recovers on a retry', async () => {
    const { store, http } = setup();
    http
      .expectOne(url)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await stable();
    expect(store.status()).toBe('failed');

    store.load();
    TestBed.tick();
    expect(store.status()).toBe('loading');
    http.expectOne(url).flush({ accounts: [wallet] });
    await stable();

    expect(store.status()).toBe('loaded');
  });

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
      .expectOne({ method: 'GET', url })
      .flush({ accounts: [{ ...wallet, id: '2', name: 'Savings' }, wallet] });
    await stable();
    expect(store.accounts().map(({ name }) => name)).toEqual([
      'Savings',
      'Wallet',
    ]);
  });

  // The end-to-end tests cover a browser whose time zone isn't UTC.
  it.each([0, 23])(
    "sends today's local date with a starting balance, also at %i:30",
    async (hour) => {
      vi.useFakeTimers({
        now: new Date(2026, 0, 2, hour, 30),
        toFake: ['Date'],
      });
      const { store, http } = await setupLoaded();

      const created = store.create({ ...savings, startingBalance: -1250 });

      const request = http.expectOne({ method: 'POST', url });
      expect(request.request.body).toEqual({
        ...savings,
        startingBalance: { amount: -1250, date: '2026-01-02' },
      });
      request.error(new ProgressEvent('error'));
      await created;
    },
  );

  it("shows the API's reasons for rejecting an Account until the next attempt", async () => {
    const { store, http } = await setupLoaded();

    const rejected = store.create({ ...savings, name: '' });
    http
      .expectOne(url)
      .flush(
        { errors: { name: ['Enter a name.'] } },
        { status: 400, statusText: 'Bad Request' },
      );

    expect(await rejected).toBe(false);
    expect(store.saving()).toBe(false);
    expect(store.errors()).toEqual(['Enter a name.']);

    const failed = store.create(savings);
    expect(store.errors()).toEqual([]);
    http.expectOne(url).error(new ProgressEvent('error'));
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([notSaved]);

    store.clearErrors();
    expect(store.errors()).toEqual([]);
  });

  describe('editing an Account', () => {
    const visa = { id: '2', name: 'Visa', type: 'creditCard', currency: 'EUR' };

    /** The form of the Wallet is open. */
    async function setupOpened() {
      const { store, http } = await setupLoaded();
      store.open('1');
      TestBed.tick();
      http.expectOne(`${url}/1`).flush(wallet);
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
      http.expectOne(`${url}/2`).flush(visa);
      await stable();

      expect(store.opened()).toEqual(visa);
    });

    it('loads the Account again when it is opened again', async () => {
      const { store, http } = await setupOpened();

      store.open('1');
      expect(store.openedStatus()).toBe('loading');
      expect(store.opened()).toBeUndefined();
      TestBed.tick();
      http.expectOne(`${url}/1`).flush({ ...wallet, name: 'Purse' });
      await stable();

      expect(store.opened()?.name).toBe('Purse');
    });

    it("tells an Account that doesn't exist apart from one that couldn't be loaded", async () => {
      const { store, http } = await setupLoaded();

      store.open('1');
      TestBed.tick();
      http
        .expectOne(`${url}/1`)
        .flush(null, { status: 404, statusText: 'Not Found' });
      await stable();
      expect(store.openedStatus()).toBe('missing');

      store.open('1');
      TestBed.tick();
      http.expectOne(`${url}/1`).error(new ProgressEvent('error'));
      await stable();
      expect(store.openedStatus()).toBe('failed');
    });

    it('asks only for an Account, whatever the address of the page contains', async () => {
      const { store, http } = await setupLoaded();

      store.open('../health');
      TestBed.tick();

      http
        .expectOne(`${url}/..%2Fhealth`)
        .flush(null, { status: 404, statusText: 'Not Found' });
      await stable();
      expect(store.openedStatus()).toBe('missing');
    });

    it('saves the name and type and then loads the list again', async () => {
      const { store, http } = await setupOpened();

      const saved = store.edit('1', { name: 'Purse', type: 'other' });
      expect(store.saving()).toBe(true);
      const request = http.expectOne({ method: 'PUT', url: `${url}/1` });
      expect(request.request.body).toEqual({ name: 'Purse', type: 'other' });
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(await saved).toBe(true);
      expect(store.saving()).toBe(false);
      expect(store.status()).toBe('loading');
      TestBed.tick();
      http.expectOne({ method: 'GET', url }).flush({ accounts: [] });
      await stable();
    });

    it("doesn't blame the Account opened since for an earlier one that couldn't be saved", async () => {
      const { store, http } = await setupOpened();
      const failed = store.edit('1', { name: '', type: 'cash' });

      store.open('2');
      TestBed.tick();
      http.expectOne(`${url}/2`).flush(visa);
      http.expectOne(`${url}/1`).error(new ProgressEvent('error'));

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
    expect(store.errors()).toEqual([notSaved]);
  });
});
