import {
  HttpErrorResponse,
  provideHttpClient,
  withFetch,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences, Preferences } from '@kontorfish/shared/data-access';
import { AccountPageStore } from './account-page.store';
import { NewTransaction, TransactionsStore } from './transactions.store';

const url = '/api/accounts/1/transactions';
const origin = document.location.origin;
/** The address of the list on the day it is in this time zone. */
const listIn = (timeZone: string) => `${origin}${url}?timeZone=${timeZone}`;
const listUrl = listIn('America/New_York');
const accountsUrl = `${origin}/api/accounts`;
const payeesUrl = `${origin}/api/payees`;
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
  otherAccount: null,
  recurringTransactionId: null,
};
const rent = { ...groceries, id: 'r', date: '2027-01-01', amount: -120000 };
const transactionUrl = '/api/transactions/a';
const deletionUrl = `${transactionUrl}?version=7`;
const loadedTransaction = {
  id: 'a',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -1250,
  date: '2026-12-01',
  title: 'Groceries',
  payee: null,
  otherAccount: null,
  description: null,
  recurringTransaction: { id: 'x', title: 'Weekly box' },
  version: 7,
  otherVersion: null,
};
const coffee: NewTransaction = {
  amount: -350,
  date: '2026-12-02',
  title: 'Coffee',
  payeeName: 'Corner shop',
  description: null,
};

describe('TransactionsStore', () => {
  /** Answers the requests for payees that a test doesn't answer itself. */
  const stable = () => {
    TestBed.inject(HttpTestingController)
      .match(payeesUrl)
      .forEach((request) => request.flush({ payees: [] }));
    return TestBed.inject(ApplicationRef).whenStable();
  };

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
        TransactionsStore,
      ],
    });
    const store = TestBed.inject(TransactionsStore);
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

  it('loads the payees each time a form is opened, without those before', async () => {
    const { store, http } = setup();
    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({
      payees: [
        { id: 'p-rewe', name: 'Rewe' },
        { id: 'p-bakery', name: 'Bakery' },
      ],
    });
    await stable();
    expect(store.payees()).toEqual([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-bakery', name: 'Bakery' },
    ]);

    store.openTransaction('1', 'a');
    expect(store.payees()).toBeNull();
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({ payees: [] });
    await stable();
    expect(store.payees()).toEqual([]);
  });

  it("opens both forms while the payees are loading and if they can't be loaded", async () => {
    const { store, http } = setup();
    store.openForm('1');
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    TestBed.tick();
    await vi.waitFor(() => expect(store.formStatus()).toBe('loaded'));
    expect(store.payees()).toBeNull();
    http.expectOne(payeesUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.payees()).toBeNull();

    store.openTransaction('1', 'a');
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http
      .expectOne(payeesUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await stable();
    expect(store.openedStatus()).toBe('loaded');
    expect(store.payees()).toBeNull();
  });

  it("records a transaction with the User's time zone, and loads an open list again", async () => {
    const { store, page, http } = await setupLoaded();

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
    expect(page.status()).toBe('loading');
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
    const { store, page, http } = await setupLoaded();
    page.unload();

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

  it.each(['new', 'edited'])(
    "loads the payees again if the payee of the %s transaction doesn't exist any more",
    async (kind) => {
      const { store, http } = setup();
      if (kind === 'new') store.openForm();
      else store.openTransaction('1', 'a');
      TestBed.tick();
      http.expectOne(accountsUrl).flush({ accounts: [wallet] });
      if (kind === 'edited') {
        http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
      }
      const rewe = { id: 'p-rewe', name: 'Rewe' };
      http.expectOne(payeesUrl).flush({ payees: [rewe] });
      await stable();
      const sent = { ...coffee, payeeName: undefined, payeeId: rewe.id };

      const saving =
        kind === 'new'
          ? store.record('1', sent)
          : store.edit('a', { ...sent, accountId: '1', version: 7 });
      const request = http.expectOne(
        kind === 'new' ? '/api/accounts/1/transactions' : transactionUrl,
      );
      expect(request.request.body).toMatchObject({ payeeId: rewe.id });
      request.flush(
        {
          errors: [{ pointer: '#/payeeId', code: 'payee.unknown', params: {} }],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(await saving).toBe(false);
      expect(store.errors()).toEqual([
        { reason: 'invalidInput', code: 'payee.unknown', params: {} },
      ]);
      TestBed.tick();
      http.expectOne(payeesUrl).flush({ payees: [] });
      await stable();
      expect(store.payees()).toEqual([]);
      if (kind === 'edited') expect(store.openedStatus()).toBe('loaded');
      else expect(store.formStatus()).toBe('loaded');
    },
  );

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
    store.openTransaction('1', 'a');
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    http.expectOne(accountsUrl).flush({ accounts: [visa, wallet, yen] });
    await stable();
    expect(store.openedStatus()).toBe('loaded');
    expect(store.opened()).toEqual(loadedTransaction);

    store.openTransaction('1', 'a');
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

  it("says that a transaction doesn't exist if the page's address names another Account", async () => {
    const { store, http } = setup();
    store.openTransaction('2', 'a');
    TestBed.tick();
    http.expectOne(`${origin}${transactionUrl}`).flush(loadedTransaction);
    http.expectOne(accountsUrl).flush({ accounts: [visa, wallet] });
    await stable();

    expect(store.openedStatus()).toBe('missing');
    expect(store.opened()).toBeUndefined();
  });

  it('offers to move a transaction only to Accounts with its currency, and always its own', async () => {
    const { store, http } = setup();
    const openWith = async (accounts: object[]) => {
      store.openTransaction('1', 'a');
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

  it("always offers the Account of a transfer's other side, so that saving doesn't delete that side", async () => {
    const { store, http } = setup();
    const openWith = async (accounts: object[]) => {
      store.openTransaction('1', 'a');
      TestBed.tick();
      http.expectOne(`${origin}${transactionUrl}`).flush({
        ...loadedTransaction,
        otherAccount: { id: '2', name: 'Visa' },
        otherVersion: 8,
      });
      http.expectOne(accountsUrl).flush({ accounts });
      await stable();
      return store.openedAccounts();
    };

    const own = { id: '1', name: 'Wallet', currency: 'EUR' };
    const other = { id: '2', name: 'Visa', currency: 'EUR' };
    expect(await openWith([])).toEqual([other, own]);
    expect(await openWith([wallet])).toEqual([other, wallet]);
    expect(await openWith([visa, wallet])).toEqual([visa, wallet]);
  });

  it("doesn't open a transaction without the Accounts to choose from", async () => {
    const { store, http } = setup();
    store.openTransaction('1', 'a');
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

    const edited = store.edit('a', { ...coffee, accountId: '2', version: 7 });
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'PUT', url: transactionUrl });
    expect(request.request.body).toEqual({
      ...coffee,
      accountId: '2',
      version: 7,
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

    const edited = store.edit('a', { ...coffee, accountId: '2', version: 7 });
    http
      .expectOne(transactionUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });

    expect(await edited).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'missing' }]);
  });

  it('deletes a transaction and loads an open list again', async () => {
    const { store, http } = await setupLoaded();

    const deleted = store.delete('a', 7, null);
    expect(store.saving()).toBe(true);
    http
      .expectOne({ method: 'DELETE', url: deletionUrl })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(await deleted).toBe(true);
    expect(store.saving()).toBe(false);
    TestBed.tick();
    http
      .expectOne({ method: 'GET', url: listUrl })
      .flush({ account: wallet, transactions: [] });
    await stable();
  });

  it('deletes a transfer with the versions of both sides', async () => {
    const { store, http } = setup();

    const deleted = store.delete('a', 7, 8);
    http
      .expectOne({ method: 'DELETE', url: `${deletionUrl}&otherVersion=8` })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(await deleted).toBe(true);
  });

  it('tells a failed deletion apart from one without an answer, after which trying again succeeds', async () => {
    const { store, http } = setup();

    const failed = store.delete('a', 7, null);
    http
      .expectOne(deletionUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notDeleted' }]);

    const unanswered = store.delete('a', 7, null);
    http
      .expectOne(deletionUrl)
      .error(new ProgressEvent('error'), { status: 0, statusText: '-' });
    expect(await unanswered).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeDeleted' }]);

    const again = store.delete('a', 7, null);
    http
      .expectOne(deletionUrl)
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await again).toBe(true);
    expect(store.errors()).toEqual([]);
  });

  it('says that a transaction to edit or delete has changed since it was opened', async () => {
    const { store, http } = setup();
    const conflict = { status: 409, statusText: 'Conflict' };

    const edited = store.edit('a', { ...coffee, accountId: '2', version: 7 });
    http.expectOne(transactionUrl).flush(null, conflict);
    expect(await edited).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'outdated' }]);

    const deleted = store.delete('a', 7, null);
    http.expectOne(deletionUrl).flush(null, conflict);
    expect(await deleted).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'outdated' }]);
  });

  it('asks only for a transaction, whatever the address of the page contains', async () => {
    const { store, http } = setup();

    store.openTransaction('1', '../health');
    TestBed.tick();

    http
      .expectOne(`${origin}/api/transactions/..%2Fhealth`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.openedStatus()).toBe('missing');
  });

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
            version: 7,
            acceptBeforeStart: accept,
          }),
        transactionUrl,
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

    it('names every Account of a transfer that starts later', async () => {
      const { store, http } = setup();

      const saved = store.record('1', { ...coffee, otherAccountId: '2' });
      const request = http.expectOne(url);
      expect(request.request.body.otherAccountId).toBe('2');
      const [{ pointer, code }] = warning.errors;
      request.flush(
        {
          errors: [
            {
              pointer,
              code,
              params: { start: '2026-12-03', account: 'Wallet' },
            },
            { pointer, code, params: { start: '2026-12-05', account: 'Visa' } },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(await saved).toBe(false);
      expect(store.errors()).toEqual([
        { reason: 'beforeStart', start: '2026-12-03', account: 'Wallet' },
        { reason: 'beforeStart', start: '2026-12-05', account: 'Visa' },
      ]);
    });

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

  it('asks before an edit deletes the other side of a transfer, together with the warning', async () => {
    const { store, http } = setup();
    const changes = {
      ...coffee,
      accountId: '1',
      version: 7,
      otherVersion: 8,
    };

    const asked = store.edit('a', changes);
    http.expectOne(transactionUrl).flush(
      {
        errors: [
          {
            pointer: '#/otherAccountId',
            code: 'transfer.deletesOtherSide',
            params: { account: 'Savings' },
          },
          {
            pointer: '#/date',
            code: 'date.beforeStart',
            params: { start: '2026-12-03', account: 'Wallet' },
          },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(await asked).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'deletesOtherSide', account: 'Savings' },
      { reason: 'beforeStart', start: '2026-12-03', account: 'Wallet' },
    ]);

    const accepted = store.edit('a', {
      ...changes,
      acceptOtherSideDeletion: true,
    });
    const request = http.expectOne(transactionUrl);
    expect(request.request.body.acceptOtherSideDeletion).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(await accepted).toBe(true);
    expect(store.errors()).toEqual([]);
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
        AccountPageStore,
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

  it('gives up loading the Accounts after 5 seconds and saving after 10', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withFetch()),
        AccountPageStore,
        TransactionsStore,
      ],
    });
    const store = TestBed.inject(TransactionsStore);
    store.openForm('1');
    TestBed.tick();
    const recorded = store.record('1', coffee);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(store.formStatus()).toBe('failed');

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.saving()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await recorded).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
  });
});
