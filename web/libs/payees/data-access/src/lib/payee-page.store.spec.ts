import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { PayeePageStore } from './payee-page.store';

const urlOf = (id: string, timeZone = 'America/New_York') =>
  `${document.location.origin}/api/payees/${id}/overview?timeZone=${timeZone}`;
const rewe = {
  id: 'p',
  name: 'Rewe',
  totals: [{ currency: 'EUR', expenses: 1290, income: 300 }],
  recurringTransactions: [],
  upcoming: [] as object[],
  moreUpcoming: null as string | null,
  transactions: [] as object[],
  moreTransactions: null as string | null,
};
const transaction = (id: string) => ({
  id,
  date: '2026-12-01',
  amount: -1290,
  title: 'Groceries',
  account: { id: 'a', name: 'Wallet', currency: 'EUR' },
  recurringTransactionId: null,
});

describe('PayeePageStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    const timeZone = signal('America/New_York');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TIME_ZONE, useValue: timeZone },
        PayeePageStore,
      ],
    });
    const store = TestBed.inject(PayeePageStore);
    const http = TestBed.inject(HttpTestingController);
    const answer = async (body: typeof rewe | null, url = urlOf('p')) => {
      TestBed.tick();
      http.expectOne(url).flush(body);
      await stable();
    };
    return { store, http, timeZone, answer };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the payee anew with every visit, without showing an earlier one', async () => {
    const { store, answer } = setup();
    store.load('p');
    expect(store.status()).toBe('loading');
    await answer(rewe);
    expect(store.status()).toBe('loaded');
    expect(store.payee()).toEqual(rewe);

    store.unload();
    expect(store.payee()).toBeUndefined();
    store.load('p');
    expect(store.status()).toBe('loading');
    expect(store.payee()).toBeUndefined();
    await answer({ ...rewe, name: 'Rewe Markt' });
    expect(store.payee()?.name).toBe('Rewe Markt');

    store.load('p');
    expect(store.payee()).toBeUndefined();
    await answer(rewe);
    expect(store.payee()).toEqual(rewe);
  });

  it('loads it again when another time zone decides which day is today', async () => {
    const { store, timeZone, answer } = setup();
    store.load('p');
    await answer(rewe);

    timeZone.set('UTC');
    await answer({ ...rewe, totals: [] }, urlOf('p', 'UTC'));

    expect(store.payee()?.totals).toEqual([]);
  });

  it.each([
    [404, 'missing'],
    [500, 'failed'],
  ])("says after a %i that it is '%s'", async (status, expected) => {
    const { store, http } = setup();
    store.load('p');
    TestBed.tick();
    http.expectOne(urlOf('p')).flush(null, { status, statusText: 'Error' });
    await stable();

    expect(store.status()).toBe(expected);
    expect(store.payee()).toBeUndefined();
  });

  describe("the payee's transactions", () => {
    const moreUrl = (after: string) =>
      `/api/payees/p/transactions/more?after=${after}`;
    const [first, second, third, upcoming, later] = [
      'first',
      'second',
      'third',
      'upcoming',
      'later',
    ].map(transaction);
    const withMore = {
      ...rewe,
      upcoming: [upcoming],
      moreUpcoming: 'u1',
      transactions: [first],
      moreTransactions: 't1',
    };

    async function setupWithMore() {
      const context = setup();
      context.store.load('p');
      await context.answer(withMore);
      return context;
    }

    it('are in two sections, each of which loads its parts until there are no more', async () => {
      const { store, http } = await setupWithMore();
      expect(store.upcoming()).toEqual([upcoming]);
      expect(store.transactions()).toEqual([first]);
      expect(store.moreUpcoming()).toBe('available');

      store.loadMore('transactions');
      expect(store.moreTransactions()).toBe('loading');
      http
        .expectOne(moreUrl('t1'))
        .flush({ transactions: [second], more: 't2' });
      await stable();
      expect(store.moreTransactions()).toBe('available');
      store.loadMore('transactions');
      http
        .expectOne(moreUrl('t2'))
        .flush({ transactions: [third], more: null });
      await stable();
      expect(store.transactions()).toEqual([first, second, third]);
      expect(store.moreTransactions()).toBe('none');
      expect(store.upcoming()).toEqual([upcoming]);

      store.loadMore('upcoming');
      http
        .expectOne(moreUrl('u1'))
        .flush({ transactions: [later], more: null });
      await stable();
      expect(store.upcoming()).toEqual([upcoming, later]);
      expect(store.moreUpcoming()).toBe('none');
    });

    it('stay if a further part fails, which can be loaded again', async () => {
      const { store, http } = await setupWithMore();

      store.loadMore('transactions');
      http.expectOne(moreUrl('t1')).error(new ProgressEvent('error'));
      await stable();
      expect(store.status()).toBe('loaded');
      expect(store.transactions()).toEqual([first]);
      expect(store.moreTransactions()).toBe('failed');

      store.loadMore('transactions');
      http
        .expectOne(moreUrl('t1'))
        .flush({ transactions: [second], more: null });
      await stable();
      expect(store.transactions()).toEqual([first, second]);
    });

    it('are forgotten with the page, and so is a part that arrives later', async () => {
      const { store, http, answer } = await setupWithMore();
      store.loadMore('transactions');
      const late = http.expectOne(moreUrl('t1'));

      store.unload();
      expect(store.upcoming()).toEqual([]);
      expect(store.transactions()).toEqual([]);
      store.load('p');
      await answer({ ...withMore });
      late.flush({ transactions: [second], more: null });
      await stable();

      expect(store.transactions()).toEqual([first]);
      expect(store.moreTransactions()).toBe('available');
    });
  });

  it('never lets the ID lead to another endpoint', () => {
    const { store, http } = setup();
    store.load('../accounts');
    TestBed.tick();
    http.expectOne(urlOf('..%2Faccounts'));
  });
});
