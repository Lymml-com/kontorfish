import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences } from '@kontorfish/shared/data-access';
import { AccountPageStore } from './account-page.store';
import { StartingBalanceStore } from './starting-balance.store';
import { TransactionPageStore } from './transaction-page.store';

const url = '/api/accounts/1/transactions';
const origin = document.location.origin;
const listUrl = `${origin}${url}?timeZone=America/New_York`;
const accountsUrl = `${origin}/api/accounts`;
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
const startingBalanceUrl = '/api/accounts/1/starting-balance';
const loadedStartingBalance = {
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: 10000,
  date: '2026-12-01',
  version: 7,
};
const deletionUrl = `${startingBalanceUrl}?version=7`;

describe('StartingBalanceStore', () => {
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
        TransactionPageStore,
        StartingBalanceStore,
      ],
    });
    const store = TestBed.inject(StartingBalanceStore);
    const page = TestBed.inject(AccountPageStore);
    TestBed.tick();
    return { store, page, http: TestBed.inject(HttpTestingController) };
  }

  /** The page of the Wallet is open. */
  async function setupLoaded() {
    const { store, page, http } = setup();
    page.load('1');
    TestBed.tick();
    http.expectOne(listUrl).flush({
      account: wallet,
      upcoming: [rent],
      moreUpcoming: null,
      transactions: [groceries],
      moreTransactions: null,
    });
    await stable();
    return { store, page, http };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(HttpTestingController).verify();
  });

  it('loads the Account to add one to, but not one that is missing', async () => {
    const { store, http } = setup();
    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.formAccount()).toEqual(wallet);

    store.openForm('9');
    expect(store.formStatus()).toBe('loading');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.formStatus()).toBe('missing');
    expect(store.formAccount()).toBeUndefined();
  });

  it('loads the starting balance to correct each time, without the one before', async () => {
    const { store, http } = setup();
    store.openStartingBalance('1');
    TestBed.tick();
    http
      .expectOne(`${origin}${startingBalanceUrl}`)
      .flush(loadedStartingBalance);
    await stable();
    expect(store.startingBalanceStatus()).toBe('loaded');
    expect(store.startingBalance()).toEqual(loadedStartingBalance);

    store.openStartingBalance('1');
    expect(store.startingBalanceStatus()).toBe('loading');
    expect(store.startingBalance()).toBeUndefined();
    TestBed.tick();
    http
      .expectOne(`${origin}${startingBalanceUrl}`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.startingBalanceStatus()).toBe('missing');
  });

  const entered = { amount: -500, date: '2026-11-30' };
  const changes = { ...entered, version: 7 };
  type Store = InstanceType<typeof StartingBalanceStore>;
  it.each([
    [
      'adds',
      (store: Store) => store.addStartingBalance('1', entered),
      'POST',
      entered,
    ],
    [
      'corrects',
      (store: Store) => store.editStartingBalance('1', changes),
      'PUT',
      changes,
    ],
  ] as const)(
    "%s a starting balance with the User's time zone, and loads an open list again",
    async (_, save, method, input) => {
      const { store, http } = await setupLoaded();

      const saved = save(store);
      const request = http.expectOne({ method, url: startingBalanceUrl });
      expect(request.request.body).toEqual({
        ...input,
        timeZone: 'America/New_York',
      });
      request.flush(null);

      expect(await saved).toBe(true);
      TestBed.tick();
      http
        .expectOne({ method: 'GET', url: listUrl })
        .flush({ account: wallet, transactions: [] });
      await stable();
    },
  );

  describe('before the starting balance', () => {
    const warning = {
      errors: [
        {
          pointer: '#/date',
          code: 'date.beforeStart',
          params: { start: '2026-12-01' },
        },
      ],
    };
    const saves = [
      [
        'adding a starting balance',
        (store: InstanceType<typeof StartingBalanceStore>, accept?: boolean) =>
          store.addStartingBalance('1', {
            amount: 500,
            date: '2026-12-01',
            acceptBeforeStart: accept,
          }),
        startingBalanceUrl,
      ],
      [
        'correcting a starting balance',
        (store: InstanceType<typeof StartingBalanceStore>, accept?: boolean) =>
          store.editStartingBalance('1', {
            amount: 500,
            date: '2026-12-01',
            version: 7,
            acceptBeforeStart: accept,
          }),
        startingBalanceUrl,
      ],
    ] as const;

    it.each(saves)(
      'warns with the day the Account starts when %s',
      async (_, save, saveUrl) => {
        const { store, http } = setup();

        const saved = save(store);
        http
          .expectOne(saveUrl)
          .flush(warning, { status: 400, statusText: 'Bad Request' });

        expect(await saved).toBe(false);
        expect(store.errors()).toEqual([
          { reason: 'beforeStart', start: '2026-12-01' },
        ]);
      },
    );

    it.each(saves)(
      'says that the User has accepted it when %s anyway',
      async (_, save, saveUrl) => {
        const { store, http } = setup();

        const saved = save(store, true);
        const request = http.expectOne(saveUrl);
        expect(request.request.body.acceptBeforeStart).toBe(true);
        request.flush(null, { status: 204, statusText: 'No Content' });

        expect(await saved).toBe(true);
        expect(store.errors()).toEqual([]);
      },
    );
  });

  it('says why a starting balance was not saved', async () => {
    const { store, http } = setup();
    const entered = { amount: 500, date: '2026-12-01' };

    const second = store.addStartingBalance('1', entered);
    http.expectOne(startingBalanceUrl).flush(
      {
        errors: [{ pointer: '#', code: 'startingBalance.exists', params: {} }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(await second).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'invalidInput', code: 'startingBalance.exists', params: {} },
    ]);

    const deletedSince = store.editStartingBalance('1', {
      ...entered,
      version: 7,
    });
    http
      .expectOne(startingBalanceUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await deletedSince).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'missing' }]);
  });

  it('says that a starting balance to correct or delete has changed since it was opened', async () => {
    const { store, http } = setup();
    const conflict = { status: 409, statusText: 'Conflict' };

    const edited = store.editStartingBalance('1', {
      amount: 500,
      date: '2026-12-01',
      version: 7,
    });
    http.expectOne(startingBalanceUrl).flush(null, conflict);
    expect(await edited).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'outdated' }]);

    const deleted = store.deleteStartingBalance('1', 7);
    http.expectOne(deletionUrl).flush(null, conflict);
    expect(await deleted).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'outdated' }]);
  });

  it('deletes a starting balance, also if it is already gone', async () => {
    const { store, http } = await setupLoaded();

    const deleted = store.deleteStartingBalance('1', 7);
    http
      .expectOne({ method: 'DELETE', url: deletionUrl })
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(await deleted).toBe(true);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, transactions: [] });
    await stable();
  });

  it('asks only for an Account, whatever the address of the page contains', async () => {
    const { store, http } = setup();

    store.openStartingBalance('../health');
    TestBed.tick();

    http
      .expectOne(`${origin}/api/accounts/..%2Fhealth/starting-balance`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.startingBalanceStatus()).toBe('missing');
  });

  it("doesn't show in a form opened since why an earlier one failed", async () => {
    const { store, http } = setup();
    const failed = store.addStartingBalance('1', {
      amount: 500,
      date: '2026-12-01',
    });

    store.openStartingBalance('1');
    TestBed.tick();
    http
      .expectOne(`${origin}${startingBalanceUrl}`)
      .flush(loadedStartingBalance);
    http
      .expectOne({ method: 'POST', url: startingBalanceUrl })
      .flush(null, { status: 500, statusText: '-' });

    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([]);
    await stable();
  });
});
