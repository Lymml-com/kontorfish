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
const accountsUrl = `${origin}/api/accounts`;
const wallet = {
  id: '1',
  name: 'Wallet',
  currency: 'EUR',
  balance: -1250,
  projectedBalance: -121250,
};
const visa = { id: '2', name: 'Visa', currency: 'EUR', balance: 0 };
const yen = { id: '3', name: 'Yen', currency: 'JPY', balance: 0 };
const groceries = {
  id: 'a',
  type: 'ordinary',
  date: '2026-12-01',
  amount: -1250,
  title: 'Groceries',
  payee: null,
};
const rent = { ...groceries, id: 'r', date: '2027-01-01', amount: -120000 };
const transactionUrl = '/api/transactions/a';
const startingBalanceUrl = '/api/accounts/1/starting-balance';
const loadedStartingBalance = {
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: 10000,
  date: '2026-12-01',
};
const loadedTransaction = {
  id: 'a',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -1250,
  date: '2026-12-01',
  title: 'Groceries',
  payee: null,
  description: null,
};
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
    const salary = { ...groceries, id: 's', date: '2026-11-30', amount: 2000 };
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

  it('asks only for an Account or a transaction, whatever the address of the page contains', async () => {
    const { store, http } = setup();

    store.load('../health');
    store.openTransaction('../health');
    store.openStartingBalance('../health');
    TestBed.tick();

    for (const path of [
      'accounts/..%2Fhealth/transactions?timeZone=America/New_York',
      'transactions/..%2Fhealth',
      'accounts/..%2Fhealth/starting-balance',
    ]) {
      http
        .expectOne(`${origin}/api/${path}`)
        .flush(null, { status: 404, statusText: 'Not Found' });
    }
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.status()).toBe('missing');
    expect(store.openedStatus()).toBe('missing');
    expect(store.startingBalanceStatus()).toBe('missing');
  });

  it("loads the form's Accounts each time, without those before", async () => {
    const { store, http } = setup();
    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [visa, wallet] });
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.formAccount()).toEqual(wallet);
    expect(store.formAccounts()).toEqual([visa, wallet]);

    store.openForm('1');
    expect(store.formStatus()).toBe('loading');
    expect(store.formAccount()).toBeUndefined();
    expect(store.formAccounts()).toEqual([]);
    TestBed.tick();
    http
      .expectOne(accountsUrl)
      .flush({ accounts: [{ ...wallet, name: 'Purse' }] });
    await stable();
    expect(store.formAccount()?.name).toBe('Purse');
  });

  it('opens a form without an Account, but not for one that is missing', async () => {
    const { store, http } = setup();
    store.openForm();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.formAccount()).toBeUndefined();

    store.openForm('9');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.formStatus()).toBe('missing');

    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.formStatus()).toBe('failed');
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
    http.expectOne({ method: 'GET', url: listUrl }).flush({
      account: wallet,
      upcoming: [rent],
      moreUpcoming: null,
      transactions: [groceries],
      moreTransactions: null,
    });
    await stable();
  });

  it('loads the transaction to edit each time, without the one before', async () => {
    const { store, http } = setup();
    store.openTransaction('a');
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    http.expectOne(accountsUrl).flush({ accounts: [visa, wallet, yen] });
    await stable();
    expect(store.openedStatus()).toBe('loaded');
    expect(store.opened()).toEqual(loadedTransaction);

    store.openTransaction('a');
    expect(store.openedStatus()).toBe('loading');
    expect(store.opened()).toBeUndefined();
    TestBed.tick();
    http
      .expectOne(`${origin}${transactionUrl}`)
      .flush({ ...loadedTransaction, title: 'Bread' });
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.opened()?.title).toBe('Bread');
  });

  it('offers to move a transaction only to Accounts with its currency, and always its own', async () => {
    const { store, http } = setup();
    const openWith = async (accounts: object[]) => {
      store.openTransaction('a');
      TestBed.tick();
      http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
      http.expectOne(accountsUrl).flush({ accounts });
      await stable();
      return store.openedAccounts().map(({ name }) => name);
    };

    expect(await openWith([visa, wallet, yen])).toEqual(['Visa', 'Wallet']);
    // Otherwise the form would show another one, and saving would move the transaction there.
    expect(await openWith([visa])).toEqual(['Wallet', 'Visa']);
  });

  it("doesn't open a transaction without the Accounts to choose from", async () => {
    const { store, http } = setup();
    store.openTransaction('a');
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    TestBed.tick();
    expect(store.openedStatus()).toBe('loading');
    expect(store.opened()).toBeUndefined();

    http.expectOne(accountsUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.openedStatus()).toBe('failed');
    expect(store.opened()).toBeUndefined();
  });

  it("edits a transaction with the User's time zone, and loads an open list again", async () => {
    const { store, http } = await setupLoaded();

    const edited = store.edit('a', { ...coffee, accountId: '2' });
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'PUT', url: transactionUrl });
    expect(request.request.body).toEqual({
      ...coffee,
      accountId: '2',
      timeZone: 'America/New_York',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(await edited).toBe(true);
    expect(store.saving()).toBe(false);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, transactions: [] });
    await stable();
  });

  it('says that a transaction to edit has been deleted in the meantime', async () => {
    const { store, http } = setup();

    const edited = store.edit('a', { ...coffee, accountId: '2' });
    http
      .expectOne(transactionUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(await edited).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'missing' }]);
  });

  it('deletes a transaction and loads an open list again', async () => {
    const { store, http } = await setupLoaded();

    const deleted = store.delete('a');
    expect(store.saving()).toBe(true);
    http
      .expectOne({ method: 'DELETE', url: transactionUrl })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(await deleted).toBe(true);
    expect(store.saving()).toBe(false);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, transactions: [] });
    await stable();
  });

  it('tells a failed deletion apart from one without an answer, after which trying again succeeds', async () => {
    const { store, http } = setup();

    const failed = store.delete('a');
    http
      .expectOne(transactionUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notDeleted' }]);

    const unanswered = store.delete('a');
    http
      .expectOne(transactionUrl)
      .error(new ProgressEvent('error'), { status: 0, statusText: '-' });
    expect(await unanswered).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeDeleted' }]);

    const again = store.delete('a');
    http
      .expectOne(transactionUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await again).toBe(true);
    expect(store.errors()).toEqual([]);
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

  it.each([
    ['adds', 'addStartingBalance', 'POST'],
    ['corrects', 'editStartingBalance', 'PUT'],
  ] as const)(
    "%s a starting balance with the User's time zone, and loads an open list again",
    async (_, save, method) => {
      const { store, http } = await setupLoaded();

      const saved = store[save]('1', { amount: -500, date: '2026-11-30' });
      const request = http.expectOne({ method, url: startingBalanceUrl });
      expect(request.request.body).toEqual({
        amount: -500,
        date: '2026-11-30',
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
        'recording a transaction',
        (store: InstanceType<typeof TransactionsStore>, accept?: boolean) =>
          store.record('1', { ...coffee, acceptBeforeStart: accept }),
        url,
      ],
      [
        'editing a transaction',
        (store: InstanceType<typeof TransactionsStore>, accept?: boolean) =>
          store.edit('a', {
            ...coffee,
            accountId: '1',
            acceptBeforeStart: accept,
          }),
        transactionUrl,
      ],
      [
        'adding a starting balance',
        (store: InstanceType<typeof TransactionsStore>, accept?: boolean) =>
          store.addStartingBalance('1', {
            amount: 500,
            date: '2026-12-01',
            acceptBeforeStart: accept,
          }),
        startingBalanceUrl,
      ],
      [
        'correcting a starting balance',
        (store: InstanceType<typeof TransactionsStore>, accept?: boolean) =>
          store.editStartingBalance('1', {
            amount: 500,
            date: '2026-12-01',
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

    const deletedSince = store.editStartingBalance('1', entered);
    http
      .expectOne(startingBalanceUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await deletedSince).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'missing' }]);
  });

  it('deletes a starting balance, also if it is already gone', async () => {
    const { store, http } = await setupLoaded();

    const deleted = store.deleteStartingBalance('1');
    http
      .expectOne({ method: 'DELETE', url: startingBalanceUrl })
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(await deleted).toBe(true);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, transactions: [] });
    await stable();
  });

  it("doesn't show in a form opened since why an earlier transaction failed", async () => {
    const { store, http } = setup();
    const failed = store.record('1', coffee);

    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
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
