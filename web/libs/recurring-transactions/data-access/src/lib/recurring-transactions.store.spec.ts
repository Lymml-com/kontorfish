import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChosenPreferences } from '@kontorfish/shared/data-access';
import {
  NewRecurringTransaction,
  RecurringTransactionsStore,
} from './recurring-transactions.store';

const origin = document.location.origin;
const listUrl = `${origin}/api/recurring-transactions`;
const accountsUrl = `${origin}/api/accounts`;
const createUrl = '/api/accounts/1/recurring-transactions';
const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const rent: NewRecurringTransaction = {
  amount: -120000,
  title: 'Rent',
  payee: 'Landlord',
  description: null,
  intervalCount: 1,
  intervalUnit: 'months',
  firstDate: '2027-01-31',
  endDate: null,
};
const listedRent = { id: 'r', title: 'Rent', account: wallet };

describe('RecurringTransactionsStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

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
    http
      .expectOne(createUrl)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await created;

    expect(store.errors()).toEqual([]);
  });
});
