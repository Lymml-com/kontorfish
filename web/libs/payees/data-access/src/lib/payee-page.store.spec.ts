import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Period, TIME_ZONE } from '@kontorfish/shared/data-access';
import { PayeePageStore } from './payee-page.store';

const urlOf = (id: string, timeZone = 'America/New_York', days = '') =>
  `${document.location.origin}/api/payees/${id}/overview?timeZone=${timeZone}${days}`;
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
    const period = signal<Period>('allTime');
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
    return { store, http, timeZone, period, answer };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the payee anew with every visit, without showing an earlier one', async () => {
    const { store, period, answer } = setup();
    store.load('p', period);
    expect(store.status()).toBe('loading');
    await answer(rewe);
    expect(store.status()).toBe('loaded');
    expect(store.payee()).toEqual(rewe);

    store.unload();
    expect(store.payee()).toBeUndefined();
    store.load('p', period);
    expect(store.status()).toBe('loading');
    expect(store.payee()).toBeUndefined();
    await answer({ ...rewe, name: 'Rewe Markt' });
    expect(store.payee()?.name).toBe('Rewe Markt');

    store.load('p', period);
    expect(store.payee()).toBeUndefined();
    await answer(rewe);
    expect(store.payee()).toEqual(rewe);
  });

  it('loads it again when another time zone decides which day is today', async () => {
    const { store, timeZone, period, answer } = setup();
    store.load('p', period);
    await answer(rewe);

    timeZone.set('UTC');
    await answer({ ...rewe, totals: [] }, urlOf('p', 'UTC'));

    expect(store.payee()?.totals).toEqual([]);
  });

  describe('in a period', () => {
    beforeEach(() =>
      vi.useFakeTimers({
        now: new Date('2027-01-01T04:30Z'),
        toFake: ['Date'],
      }),
    );
    afterEach(() => vi.useRealTimers());

    it('asks for its days in the time zone that applies, which it shows', async () => {
      const { store, period, timeZone, answer } = setup();
      period.set('thisMonth');
      store.load('p', period);
      expect(store.days()).toEqual({ from: '2026-12-01', to: '2026-12-31' });
      await answer(
        rewe,
        urlOf('p', undefined, '&from=2026-12-01&to=2026-12-31'),
      );

      timeZone.set('UTC');
      await answer(rewe, urlOf('p', 'UTC', '&from=2027-01-01&to=2027-01-31'));
      expect(store.days()).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    });

    it('works out anew which day is today with each visit', async () => {
      const { store, period, answer } = setup();
      period.set('today');
      store.load('p', period);
      await answer(
        rewe,
        urlOf('p', undefined, '&from=2026-12-31&to=2026-12-31'),
      );

      store.unload();
      vi.setSystemTime(new Date('2027-01-05T12:00Z'));
      store.load('p', period);
      await answer(
        rewe,
        urlOf('p', undefined, '&from=2027-01-05&to=2027-01-05'),
      );
    });

    it('keeps only what the payee is called while another one is loaded, and can try that again', async () => {
      const { store, http, period, answer } = setup();
      store.load('p', period);
      await answer({ ...rewe, transactions: [transaction('first')] });
      expect(store.named()?.name).toBe('Rewe');

      period.set('yesterday');
      const url = urlOf('p', undefined, '&from=2026-12-30&to=2026-12-30');
      TestBed.tick();
      expect(store.status()).toBe('loading');
      expect(store.named()).toEqual({ id: 'p', name: 'Rewe' });
      expect(store.payee()).toBeUndefined();
      expect(store.transactions()).toEqual([]);

      http.expectOne(url).error(new ProgressEvent('error'));
      await stable();
      expect(store.status()).toBe('failed');
      expect(store.named()?.name).toBe('Rewe');

      store.retry();
      await answer({ ...rewe, totals: [] }, url);
      expect(store.payee()?.totals).toEqual([]);
    });

    it('no longer knows a payee that has disappeared, nor one of an earlier visit', async () => {
      const { store, http, period, answer } = setup();
      store.load('p', period);
      await answer(rewe);
      expect(store.named()).toBeDefined();
      store.load('q', period);
      expect(store.named()).toBeUndefined();
      await answer(rewe, urlOf('q'));
      expect(store.named()).toBeDefined();

      period.set('today');
      TestBed.tick();
      http
        .expectOne(urlOf('q', undefined, '&from=2026-12-31&to=2026-12-31'))
        .flush(null, { status: 404, statusText: 'Not Found' });
      await stable();
      expect(store.status()).toBe('missing');
      expect(store.named()).toBeUndefined();
    });

    it('loads further parts of the same days', async () => {
      const { store, http, period, answer } = setup();
      period.set('previousMonth');
      store.load('p', period);
      const days = '&from=2026-11-01&to=2026-11-30';
      await answer(
        { ...rewe, moreTransactions: 't1' },
        urlOf('p', undefined, days),
      );

      store.loadMore('transactions');
      http
        .expectOne(`/api/payees/p/transactions/more?after=t1${days}`)
        .flush({ transactions: [transaction('second')], more: null });
      await stable();
      expect(store.transactions()).toEqual([transaction('second')]);
    });
  });

  it.each([
    [404, 'missing'],
    [500, 'failed'],
  ])("says after a %i that it is '%s'", async (status, expected) => {
    const { store, http, period } = setup();
    store.load('p', period);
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
      context.store.load('p', context.period);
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
      const { store, http, period, answer } = await setupWithMore();
      store.loadMore('transactions');
      const late = http.expectOne(moreUrl('t1'));

      store.unload();
      expect(store.upcoming()).toEqual([]);
      expect(store.transactions()).toEqual([]);
      store.load('p', period);
      await answer({ ...withMore });
      late.flush({ transactions: [second], more: null });
      await stable();

      expect(store.transactions()).toEqual([first]);
      expect(store.moreTransactions()).toBe('available');
    });
  });

  describe('for the unknown payee', () => {
    const unknownUrl = (days = '') => urlOf('unknown', undefined, days);
    const overview = {
      exists: true,
      totals: [{ currency: 'EUR', expenses: 1290, income: 0 }],
      recurringTransactions: [],
      upcoming: [],
      moreUpcoming: null,
      transactions: [transaction('first')],
      moreTransactions: 't1' as string | null,
    };

    async function answerUnknown(
      http: HttpTestingController,
      body: typeof overview,
      url = unknownUrl(),
    ) {
      TestBed.tick();
      http.expectOne(url).flush(body);
      await stable();
    }

    it('loads what has no payee, and knows at once whose page it is', async () => {
      const { store, http, period, answer } = setup();
      store.load(null, period);
      expect(store.named()).toEqual({ id: null, name: null });
      expect(store.status()).toBe('loading');
      expect(store.payee()).toBeUndefined();

      await answerUnknown(http, overview);
      expect(store.status()).toBe('loaded');
      expect(store.payee()).toEqual({ id: null, name: null, ...overview });
      expect(store.transactions()).toEqual([transaction('first')]);

      store.load('p', period);
      expect(store.named()).toBeUndefined();
      expect(store.payee()).toBeUndefined();
      await answer(rewe);
      expect(store.named()).toEqual({ id: 'p', name: 'Rewe' });
    });

    it('no longer shows on the next visit what has got a payee since', async () => {
      const { store, http, period } = setup();
      store.load(null, period);
      await answerUnknown(http, overview);

      store.unload();
      expect(store.named()).toBeUndefined();
      store.load(null, period);
      expect(store.transactions()).toEqual([]);
      const nothing = {
        ...overview,
        exists: false,
        totals: [],
        transactions: [],
        moreTransactions: null,
      };
      await answerUnknown(http, nothing);
      expect(store.payee()).toEqual({ id: null, name: null, ...nothing });
    });

    it('asks for the days of the period, also for further parts', async () => {
      vi.useFakeTimers({
        now: new Date('2027-01-01T12:00Z'),
        toFake: ['Date'],
      });
      try {
        const { store, http, period } = setup();
        period.set('previousMonth');
        store.load(null, period);
        const days = '&from=2026-12-01&to=2026-12-31';
        await answerUnknown(http, overview, unknownUrl(days));

        store.loadMore('transactions');
        http
          .expectOne(`/api/payees/unknown/transactions/more?after=t1${days}`)
          .flush({ transactions: [transaction('second')], more: null });
        await stable();
        expect(store.transactions()).toEqual(
          ['first', 'second'].map(transaction),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([404, 500])(
      'says after a %i that it failed, because it is never missing, and can try again',
      async (status) => {
        const { store, http, period } = setup();
        store.load(null, period);
        TestBed.tick();
        http
          .expectOne(unknownUrl())
          .flush(null, { status, statusText: 'Error' });
        await stable();
        expect(store.status()).toBe('failed');
        expect(store.named()).toEqual({ id: null, name: null });

        store.retry();
        await answerUnknown(http, overview);
        expect(store.status()).toBe('loaded');
      },
    );
  });

  it('never lets the ID lead to another endpoint', () => {
    const { store, http, period } = setup();
    store.load('../accounts', period);
    TestBed.tick();
    http.expectOne(urlOf('..%2Faccounts'));
  });
});
