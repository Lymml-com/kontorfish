import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences } from '@kontorfish/shared/data-access';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';
import { RecurringTransactionPageStore } from './recurring-transaction-page.store';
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
const editUrl = '/api/recurring-transactions/r';
const visa = { id: '2', name: 'Visa', currency: 'EUR' };
const yen = { id: '3', name: 'Yen', currency: 'JPY' };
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
        RecurringTransactionListStore,
        RecurringTransactionPageStore,
        RecurringTransactionsStore,
      ],
    });
    const store = TestBed.inject(RecurringTransactionsStore);
    const list = TestBed.inject(RecurringTransactionListStore);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    const answerList = async (recurringTransactions: unknown[]) => {
      TestBed.tick();
      http
        .expectOne({ method: 'GET', url: listUrl })
        .flush({ recurringTransactions });
      await stable();
    };
    return { store, list, http, answerList };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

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

    store.openForm();
    expect(store.payees()).toBeNull();
    TestBed.tick();
    http.expectOne(accountsUrl).flush({ accounts: [wallet] });
    http.expectOne(payeesUrl).flush({ payees: [] });
    await stable();
    expect(store.payees()).toEqual([]);
  });

  it("opens the form while the payees are loading and if they can't be loaded", async () => {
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
  });

  it("sets one up with the User's time zone, and loads an open list again", async () => {
    const { store, list, http, answerList } = setup();
    list.load();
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
    expect(list.recurringTransactions()).toEqual([listedRent]);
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
      store.openForm();
      TestBed.tick();
      http.expectOne(accountsUrl).flush({ accounts: [wallet] });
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
        { reason: 'unknownPayee', payeeId: landlord.id },
      ]);
      TestBed.tick();
      http.expectOne(payeesUrl).flush({ payees: [] });
      await stable();
      expect(store.payees()).toEqual([]);
      expect(store.formStatus()).toBe('loaded');
    },
  );

  it('says that it may have been saved if no answer comes, and loads an open list again', async () => {
    const { store, list, http, answerList } = setup();
    list.load();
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

  describe('for editing', () => {
    it.each([
      ['those in its currency', [visa, wallet, yen], null, [visa, wallet]],
      [
        'its own, even if that is not in the list',
        [visa],
        null,
        [wallet, visa],
      ],
      [
        'its other one, even if that is not in the list',
        [wallet, yen],
        { id: '2', name: 'Visa' },
        [visa, wallet],
      ],
    ])(
      'offers of the Accounts %s',
      async (_which, accounts, other, offered) => {
        const { store, http } = setup();
        store.openForm();
        TestBed.tick();
        http.expectOne(accountsUrl).flush({ accounts });
        await stable();

        expect(
          store.accountsFor({ account: wallet, otherAccount: other }),
        ).toEqual(offered);
      },
    );

    it('saves the changes and loads an open list again', async () => {
      const { store, list, http, answerList } = setup();
      list.load();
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

    it("says why the changes weren't saved, until the form is opened again", async () => {
      const { store, http } = setup();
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

      store.openForm();
      expect(store.errors()).toEqual([]);
      TestBed.tick();
      http.expectOne(accountsUrl).flush({ accounts: [] });
      await stable();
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
      providers: [
        provideHttpClient(withFetch()),
        RecurringTransactionListStore,
        RecurringTransactionPageStore,
        RecurringTransactionsStore,
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives up loading after 5 seconds', async () => {
    const store = TestBed.inject(RecurringTransactionsStore);
    store.openForm();
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.formStatus()).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.formStatus()).toBe('failed');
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
