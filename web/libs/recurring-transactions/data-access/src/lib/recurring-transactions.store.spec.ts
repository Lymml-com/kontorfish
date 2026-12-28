import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences } from '@kontorfish/shared/data-access';
import {
  NewRecurringTransaction,
  RecurringTransactionChanges,
  RecurringTransactionsStore,
} from './recurring-transactions.store';

const origin = document.location.origin;
const listUrl = `${origin}/api/recurring-transactions`;
const accountsUrl = `${origin}/api/accounts`;
const payeesUrl = `${origin}/api/payees`;
const createUrl = '/api/accounts/1/recurring-transactions';
const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const rent: NewRecurringTransaction = {
  amount: -120000,
  title: 'Rent',
  payeeName: 'Landlord',
  description: null,
  intervalCount: 1,
  intervalUnit: 'months',
  firstDate: '2027-01-31',
  endDate: null,
};
const listedRent = { id: 'r', title: 'Rent', account: wallet };
const openedUrl = `${origin}/api/recurring-transactions/r`;
const editUrl = '/api/recurring-transactions/r';
const deletionUrl = `${editUrl}?version=7`;
const visa = { id: '2', name: 'Visa', currency: 'EUR' };
const yen = { id: '3', name: 'Yen', currency: 'JPY' };
const openedRent = { id: 'r', title: 'Rent', account: wallet };
const changes: RecurringTransactionChanges = {
  accountId: '2',
  version: 7,
  amount: -130000,
  title: 'Rent',
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-02-28',
  endDate: null,
};

describe('RecurringTransactionsStore', () => {
  /** Answers the requests for payees that a test doesn't answer itself. */
  const stable = () => {
    TestBed.inject(HttpTestingController)
      .match(payeesUrl)
      .forEach((request) => request.flush({ payees: [] }));
    return TestBed.inject(ApplicationRef).whenStable();
  };

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ChosenPreferences,
          useValue: { value: { timeZone: 'America/New_York' } },
        },
        RecurringTransactionsStore,
      ],
    });
    const store = TestBed.inject(RecurringTransactionsStore);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    const answerList = async (recurringTransactions: unknown[]) => {
      TestBed.tick();
      http
        .expectOne({ method: 'GET', url: listUrl })
        .flush({ recurringTransactions });
      await stable();
    };
    return { store, http, answerList };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the list each time, without the one before', async () => {
    const { store, answerList } = setup();
    expect(store.status()).toBe('loading');
    store.load();
    await answerList([listedRent]);
    expect(store.status()).toBe('loaded');
    expect(store.recurringTransactions()).toEqual([listedRent]);

    store.unload();
    store.load();
    expect(store.status()).toBe('loading');
    expect(store.recurringTransactions()).toEqual([]);
    await answerList([]);
    expect(store.status()).toBe('loaded');
  });

  it.each([404, 500])(
    "says that the list couldn't be loaded after a %i",
    async (status) => {
      const { store, http } = setup();
      store.load();
      TestBed.tick();
      http.expectOne(listUrl).flush(null, { status, statusText: 'Error' });
      await stable();

      expect(store.status()).toBe('failed');
      expect(store.recurringTransactions()).toEqual([]);
    },
  );

  it('loads the Accounts for the form', async () => {
    const { store, http } = setup();
    store.openForm();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.formAccounts()).toEqual([wallet]);

    store.openForm();
    expect(store.formStatus()).toBe('loading');
    TestBed.tick();
    http.expectOne(accountsUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.formStatus()).toBe('failed');
  });

  it('loads the payees each time a form is opened, without those before', async () => {
    const { store, http } = setup();
    store.openForm();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({
      payees: [
        { id: 'p-rewe', name: 'Rewe' },
        { id: 'p-landlord', name: 'Landlord' },
      ],
    });
    await stable();
    expect(store.payees()).toEqual([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ]);

    store.openRecurringTransaction('r');
    expect(store.payees()).toBeNull();
    TestBed.tick();
    http.expectOne(openedUrl).flush(openedRent);
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({ payees: [] });
    await stable();
    expect(store.payees()).toEqual([]);
  });

  it("opens both forms while the payees are loading and if they can't be loaded", async () => {
    const { store, http } = setup();
    store.openForm();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    TestBed.tick();
    await vi.waitFor(() => expect(store.formStatus()).toBe('loaded'));
    expect(store.payees()).toBeNull();
    http.expectOne(payeesUrl).error(new ProgressEvent('error'));
    await stable();
    expect(store.formStatus()).toBe('loaded');
    expect(store.payees()).toBeNull();

    store.openRecurringTransaction('r');
    TestBed.tick();
    http.expectOne(openedUrl).flush(openedRent);
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http
      .expectOne(payeesUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await stable();
    expect(store.openedStatus()).toBe('loaded');
    expect(store.payees()).toBeNull();
  });

  it("sets one up with the User's time zone, and loads an open list again", async () => {
    const { store, http, answerList } = setup();
    store.load();
    await answerList([]);

    const created = store.create('1', rent);
    expect(store.saving()).toBe(true);
    const request = http.expectOne({ method: 'POST', url: createUrl });
    expect(request.request.body).toEqual({
      ...rent,
      timeZone: 'America/New_York',
    });
    request.flush({ id: 'r' }, { status: 201, statusText: 'Created' });

    expect(await created).toBe(true);
    expect(store.saving()).toBe(false);
    await answerList([listedRent]);
    expect(store.recurringTransactions()).toEqual([listedRent]);
  });

  it("shows the API's reasons for rejecting one until the next attempt", async () => {
    const { store, http } = setup();

    const rejected = store.create('1', { ...rent, title: '' });
    http
      .expectOne(createUrl)
      .flush(
        { errors: [{ pointer: '#/title', code: 'title.missing', params: {} }] },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(await rejected).toBe(false);
    expect(store.errors()).toEqual([
      { reason: 'invalidInput', code: 'title.missing', params: {} },
    ]);

    const failed = store.create('1', rent);
    expect(store.errors()).toEqual([]);
    http
      .expectOne(createUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(await failed).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'notSaved' }]);
  });

  it.each(['new', 'edited'])(
    "loads the payees again if the payee of the %s one doesn't exist any more",
    async (kind) => {
      const { store, http } = setup();
      if (kind === 'new') store.openForm();
      else store.openRecurringTransaction('r');
      TestBed.tick();
      http.expectOne(accountsUrl).flush({ accounts: [wallet] });
      if (kind === 'edited') http.expectOne(openedUrl).flush(openedRent);
      const landlord = { id: 'p-landlord', name: 'Landlord' };
      http.expectOne(payeesUrl).flush({ payees: [landlord] });
      await stable();

      const saving =
        kind === 'new'
          ? store.create('1', {
              ...rent,
              payeeName: undefined,
              payeeId: landlord.id,
            })
          : store.edit('r', { ...changes, payeeId: landlord.id });
      const request = http.expectOne(kind === 'new' ? createUrl : editUrl);
      expect(request.request.body).toMatchObject({ payeeId: landlord.id });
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

  it('says that it may have been saved if no answer comes, and loads an open list again', async () => {
    const { store, http, answerList } = setup();
    store.load();
    await answerList([]);

    const created = store.create('1', rent);
    http.expectOne(createUrl).error(new ProgressEvent('error'));

    expect(await created).toBe(false);
    expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);
    await answerList([listedRent]);
  });

  it('shows no error of a form that was left in a new one', async () => {
    const { store, http } = setup();
    const created = store.create('1', rent);
    store.openForm();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({ payees: [] });
    http
      .expectOne(createUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await created;

    expect(store.errors()).toEqual([]);
  });

  describe('for one that is opened', () => {
    /** Opens it and answers both requests, or only the first if it fails. */
    async function open(
      { store, http }: ReturnType<typeof setup>,
      {
        status = 200,
        accounts = [visa, wallet, yen],
        title = 'Rent',
        otherAccount = null as { id: string; name: string } | null,
      } = {},
    ) {
      store.openRecurringTransaction('r');
      expect(store.openedStatus()).toBe('loading');
      expect(store.opened()).toBeUndefined();
      TestBed.tick();
      http
        .expectOne(openedUrl)
        .flush(status === 200 ? { ...openedRent, title, otherAccount } : null, {
          status,
          statusText: 'Answer',
        });
      http.expectOne(accountsUrl).flush({ accounts });
      await stable();
    }

    it('loads it anew each time, with the Accounts in its currency', async () => {
      const context = setup();
      const { store } = context;
      await open(context);
      expect(store.openedStatus()).toBe('loaded');
      expect(store.opened()).toEqual({ ...openedRent, otherAccount: null });
      expect(store.openedAccounts()).toEqual([visa, wallet]);

      await open(context, { title: 'Flat' });
      expect(store.opened()?.title).toBe('Flat');
    });

    it('offers its own Account even if that is not in the list', async () => {
      const context = setup();
      await open(context, { accounts: [visa] });
      expect(context.store.openedAccounts()).toEqual([wallet, visa]);
    });

    it('offers its other Account even if that is not in the list', async () => {
      const context = setup();
      await open(context, {
        accounts: [wallet, yen],
        otherAccount: { id: '2', name: 'Visa' },
      });
      expect(context.store.openedAccounts()).toEqual([visa, wallet]);
    });

    it.each([
      [404, 'missing'],
      [500, 'failed'],
    ])('answers a %i with %s', async (status, expected) => {
      const context = setup();
      await open(context, { status });
      expect(context.store.openedStatus()).toBe(expected);
      expect(context.store.opened()).toBeUndefined();
      expect(context.store.openedAccounts()).toEqual([]);
    });

    it('never lets the ID lead to another endpoint', () => {
      const { store, http } = setup();
      store.openRecurringTransaction('../accounts');
      TestBed.tick();
      http.expectOne(`${origin}/api/recurring-transactions/..%2Faccounts`);
      http.expectOne(accountsUrl);
      http.expectOne(payeesUrl);
    });

    it('saves the changes and loads an open list again', async () => {
      const { store, http, answerList } = setup();
      store.load();
      await answerList([listedRent]);

      const edited = store.edit('r', changes);
      expect(store.saving()).toBe(true);
      const request = http.expectOne({ method: 'PUT', url: editUrl });
      expect(request.request.body).toEqual(changes);
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(await edited).toBe(true);
      expect(store.saving()).toBe(false);
      await answerList([]);
    });

    it('says how many transactions exist if the User first has to choose', async () => {
      const { store, http } = setup();
      const edited = store.edit('r', changes);
      http.expectOne(editUrl).flush(
        {
          errors: [
            {
              pointer: '#/applyTo',
              code: 'applyTo.missing',
              params: { count: 3 },
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(await edited).toEqual({ transactionCount: 3 });
      expect(store.errors()).toEqual([]);
      expect(store.saving()).toBe(false);
    });

    it("says why the changes weren't saved, until it is opened again", async () => {
      const context = setup();
      const { store, http } = context;
      const code = 'nextDate.beforeToday';
      const params = { min: '2027-01-15' };
      for (const [status, body, errors] of [
        [
          400,
          { errors: [{ pointer: '#/nextDate', code, params }] },
          [{ reason: 'invalidInput', code, params }],
        ],
        [404, null, [{ reason: 'missing' }]],
        [409, null, [{ reason: 'outdated' }]],
        [500, null, [{ reason: 'notSaved' }]],
      ] as const) {
        const edited = store.edit('r', changes);
        http.expectOne(editUrl).flush(body, { status, statusText: 'Error' });
        expect(await edited).toBe(false);
        expect(store.errors()).toEqual(errors);
      }

      const edited = store.edit('r', changes);
      http.expectOne(editUrl).error(new ProgressEvent('error'));
      expect(await edited).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'maybeSaved' }]);

      await open(context);
      expect(store.errors()).toEqual([]);
    });

    it.each([
      [204, 'No Content'],
      [404, 'Not Found'],
    ])(
      'is gone after deleting it (%i), and an open list is loaded again',
      async (status, statusText) => {
        const { store, http, answerList } = setup();
        store.load();
        await answerList([listedRent]);

        const deleted = store.delete('r', 7);
        expect(store.saving()).toBe(true);
        http
          .expectOne({ method: 'DELETE', url: deletionUrl })
          .flush(null, { status, statusText });

        expect(await deleted).toBe(true);
        expect(store.saving()).toBe(false);
        expect(store.errors()).toEqual([]);
        await answerList([]);
        expect(store.recurringTransactions()).toEqual([]);
      },
    );

    it("says why it wasn't deleted", async () => {
      const { store, http } = setup();

      const failed = store.delete('r', 7);
      http
        .expectOne(deletionUrl)
        .flush(null, { status: 500, statusText: 'Internal Server Error' });
      expect(await failed).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'notDeleted' }]);

      const outdated = store.delete('r', 7);
      http
        .expectOne(deletionUrl)
        .flush(null, { status: 409, statusText: 'Conflict' });
      expect(await outdated).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'outdated' }]);

      const unanswered = store.delete('r', 7);
      http.expectOne(deletionUrl).error(new ProgressEvent('error'));
      expect(await unanswered).toBe(false);
      expect(store.errors()).toEqual([{ reason: 'maybeDeleted' }]);
    });
  });
});

describe('RecurringTransactionsStore against an API that never answers', () => {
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
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withFetch()), RecurringTransactionsStore],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives up loading after 5 seconds', async () => {
    const store = TestBed.inject(RecurringTransactionsStore);
    store.load();
    store.openRecurringTransaction('r');
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.status()).toBe('loading');
    expect(store.formStatus()).toBe('loading');
    expect(store.openedStatus()).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('failed');
    expect(store.formStatus()).toBe('failed');
    expect(store.openedStatus()).toBe('failed');
  });

  it.each([
    [
      'setting one up',
      (store: InstanceType<typeof RecurringTransactionsStore>) =>
        store.create('1', rent),
      'maybeSaved',
    ],
    [
      'editing one',
      (store: InstanceType<typeof RecurringTransactionsStore>) =>
        store.edit('r', changes),
      'maybeSaved',
    ],
    [
      'deleting one',
      (store: InstanceType<typeof RecurringTransactionsStore>) =>
        store.delete('r', 7),
      'maybeDeleted',
    ],
  ])('gives up %s after 10 seconds', async (_what, send, reason) => {
    const store = TestBed.inject(RecurringTransactionsStore);
    const sent = send(store);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(store.saving()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await sent).toBe(false);
    expect(store.errors()).toEqual([{ reason }]);
  });
});
