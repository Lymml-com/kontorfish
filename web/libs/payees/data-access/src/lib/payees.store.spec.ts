import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LANGUAGE, Period, TIME_ZONE } from '@kontorfish/shared/data-access';
import { PayeesStore } from './payees.store';

const listUrl = `${document.location.origin}/api/payees/with-mentions`;
const payee = (name: string) => ({
  id: name,
  name,
  totals: [{ currency: 'EUR', expenses: 1290, income: 0 }],
  countedTransactions: 1,
  transactionCount: 2,
  recurringTransactionCount: 1,
  version: 3,
});

describe('PayeesStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    const timeZone = signal('UTC');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LANGUAGE, useValue: 'de' },
        { provide: TIME_ZONE, useValue: timeZone },
        PayeesStore,
      ],
    });
    const store = TestBed.inject(PayeesStore);
    const http = TestBed.inject(HttpTestingController);
    const answerList = async (payees: unknown[]) => {
      TestBed.tick();
      http.expectOne({ method: 'GET', url: listUrl }).flush({ payees });
      await stable();
    };
    return { store, http, answerList, timeZone };
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('loads the list each time, without the one before', async () => {
    const { store, answerList } = setup();
    expect(store.status()).toBe('loading');
    store.load();
    await answerList([payee('Rewe')]);
    expect(store.status()).toBe('loaded');
    expect(store.payees()).toEqual([payee('Rewe')]);

    store.unload();
    store.load();
    expect(store.status()).toBe('loading');
    expect(store.payees()).toEqual([]);
    await answerList([]);
    expect(store.status()).toBe('loaded');
  });

  describe('with a period', () => {
    function setupWithPeriod() {
      vi.useFakeTimers({
        now: new Date('2027-01-01T12:00Z'),
        toFake: ['Date'],
      });
      const context = setup();
      const { store, http } = context;
      const period = signal<Period>('thisMonth');
      store.load(period);
      /** Answers the only request, and returns the parameters that it had. */
      const answer = async (payees: unknown[] = [payee('Rewe')]) => {
        TestBed.tick();
        expect(store.status()).toBe('loading');
        expect(store.payees()).toEqual([]);
        const sent = http.expectOne(({ url }) => url === listUrl);
        sent.flush({ payees });
        await stable();
        const { params } = sent.request;
        return Object.fromEntries(
          params.keys().map((key) => [key, params.get(key)]),
        );
      };
      return { ...context, period, answer };
    }

    it('asks for its days, and again when the User chooses another one', async () => {
      const { store, period, answer } = setupWithPeriod();
      expect(store.days()).toEqual({ from: '2027-01-01', to: '2027-01-31' });
      expect(await answer()).toEqual({
        timeZone: 'UTC',
        from: '2027-01-01',
        to: '2027-01-31',
      });
      expect(store.payees()).toEqual([payee('Rewe')]);

      period.set('previousMonth');
      expect(await answer()).toEqual({
        timeZone: 'UTC',
        from: '2026-12-01',
        to: '2026-12-31',
      });

      period.set('allTime');
      expect(await answer()).toEqual({ timeZone: 'UTC' });
    });

    it('asks again when another time zone applies, even if the days stay the same', async () => {
      const { timeZone, answer } = setupWithPeriod();
      await answer();

      timeZone.set('Europe/Berlin');

      expect(await answer()).toMatchObject({
        timeZone: 'Europe/Berlin',
        from: '2027-01-01',
      });
    });

    it('keeps it when a save that was still running loads the list again', async () => {
      const { store, http, answer } = setupWithPeriod();
      await answer();

      const renamed = store.rename('p', { name: 'Rewe', version: 7 });
      http
        .expectOne('/api/payees/p')
        .flush(null, { status: 204, statusText: 'No Content' });
      await renamed;

      expect(await answer()).toMatchObject({ from: '2027-01-01' });
    });
  });

  it("sorts the payees by name in the User's language", async () => {
    const { store, answerList } = setup();
    store.load();
    await answerList(
      ['Zoo', 'rewe Markt', 'Öffis', 'Rewe', 'Oper', 'apotheke'].map(payee),
    );

    expect(store.payees().map(({ name }) => name)).toEqual([
      'apotheke',
      'Öffis',
      'Oper',
      'Rewe',
      'rewe Markt',
      'Zoo',
    ]);
  });

  it('has the unknown payee apart from the payees, and nothing if all have one', async () => {
    const { store, http } = setup();
    const answer = async (unknownPayee: object | null) => {
      TestBed.tick();
      http.expectOne(listUrl).flush({ payees: [payee('Rewe')], unknownPayee });
      await stable();
    };
    const unknownPayee = {
      totals: [{ currency: 'EUR', expenses: 700, income: 50 }],
      countedTransactions: 2,
    };
    store.load();
    await answer(unknownPayee);
    expect(store.unknownPayee()).toEqual(unknownPayee);
    expect(store.payees()).toEqual([payee('Rewe')]);

    store.load();
    expect(store.unknownPayee()).toBeNull();
    await answer(null);
    expect(store.unknownPayee()).toBeNull();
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
      expect(store.payees()).toEqual([]);
    },
  );

  describe('for the page of one payee', () => {
    const openedUrl = listUrl.replace('with-mentions', 'p');
    const renameUrl = '/api/payees/p';
    const opened = { id: 'p', name: 'Rwe', version: 7 };
    const changes = { name: 'Rewe', version: 7 };

    async function open(
      { store, http }: ReturnType<typeof setup>,
      body: typeof opened | null = opened,
      status = 200,
    ) {
      store.open('p');
      expect(store.openedStatus()).toBe('loading');
      expect(store.opened()).toBeUndefined();
      TestBed.tick();
      http.expectOne(openedUrl).flush(body, { status, statusText: 'Answer' });
      await stable();
    }

    it('loads it anew each time', async () => {
      const context = setup();
      await open(context);
      expect(context.store.openedStatus()).toBe('loaded');
      expect(context.store.opened()).toEqual(opened);

      await open(context, { ...opened, name: 'Rewe', version: 8 });
      expect(context.store.opened()?.name).toBe('Rewe');
    });

    it.each([
      [404, 'missing'],
      [500, 'failed'],
    ])("says after a %i that there is none: '%s'", async (status, expected) => {
      const context = setup();
      await open(context, null, status);
      expect(context.store.openedStatus()).toBe(expected);
      expect(context.store.opened()).toBeUndefined();
    });

    it('never lets the ID lead to another endpoint', () => {
      const { store, http } = setup();
      store.open('../accounts');
      TestBed.tick();
      http.expectOne(listUrl.replace('with-mentions', '..%2Faccounts'));
    });

    it('renames it and loads an open list again', async () => {
      const { store, http, answerList } = setup();
      store.load();
      await answerList([payee('Rwe')]);

      const renamed = store.rename('p', changes);
      expect(store.saving()).toBe(true);
      const request = http.expectOne({ method: 'PUT', url: renameUrl });
      expect(request.request.body).toEqual(changes);
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(await renamed).toBe(true);
      expect(store.saving()).toBe(false);
      await answerList([payee('Rewe')]);
      expect(store.payees()).toEqual([payee('Rewe')]);
    });

    it('merges it into another one and loads an open list again', async () => {
      const { store, http, answerList } = setup();
      const [kept, merged] = [{ ...payee('Rewe'), version: 8 }, payee('Rwe')];
      store.load();
      await answerList([kept, merged]);

      const done = store.merge(merged, kept);
      expect(store.saving()).toBe(true);
      const url = '/api/payees/Rwe/merge';
      const request = http.expectOne({ method: 'POST', url });
      expect(request.request.body).toEqual({
        keptPayeeId: 'Rewe',
        version: 3,
        keptVersion: 8,
      });
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(await done).toBe(true);
      expect(store.saving()).toBe(false);
      await answerList([kept]);
      expect(store.payees()).toEqual([kept]);
    });

    it("says why it wasn't merged, apart from why it wasn't renamed, until it is opened again", async () => {
      const context = setup();
      const { store, http } = context;
      const code = 'keptPayee.same';
      for (const [status, body, errors] of [
        [
          400,
          { errors: [{ pointer: '#/keptPayeeId', code, params: {} }] },
          [{ reason: 'invalidInput', code, params: {} }],
        ],
        [404, null, [{ reason: 'missing' }]],
        [409, null, [{ reason: 'outdated' }]],
        [500, null, [{ reason: 'notSaved' }]],
        [504, null, [{ reason: 'maybeSaved' }]],
      ] as const) {
        const merged = store.merge(payee('p'), payee('Rewe'));
        http
          .expectOne('/api/payees/p/merge')
          .flush(body, { status, statusText: 'Error' });
        expect(await merged).toBe(false);
        expect(store.mergeErrors()).toEqual(errors);
        expect(store.editErrors()).toEqual([]);
      }

      const renamed = store.rename('p', changes);
      http
        .expectOne(renameUrl)
        .flush(null, { status: 409, statusText: 'Conflict' });
      await renamed;
      expect(store.editErrors()).toEqual([{ reason: 'outdated' }]);
      expect(store.mergeErrors()).toEqual([]);

      await open(context);
      expect(store.editErrors()).toEqual([]);
      expect(store.mergeErrors()).toEqual([]);
    });

    it("says why it wasn't renamed, until it is opened again", async () => {
      const context = setup();
      const { store, http } = context;
      const code = 'name.takenByPayee';
      const params = { id: 'q', name: 'Rewe' };
      for (const [status, body, errors] of [
        [
          400,
          { errors: [{ pointer: '#/name', code, params }] },
          [{ reason: 'invalidInput', code, params }],
        ],
        [404, null, [{ reason: 'missing' }]],
        [409, null, [{ reason: 'outdated' }]],
        [500, null, [{ reason: 'notSaved' }]],
        [504, null, [{ reason: 'maybeSaved' }]],
      ] as const) {
        const renamed = store.rename('p', changes);
        http.expectOne(renameUrl).flush(body, { status, statusText: 'Error' });
        expect(await renamed).toBe(false);
        expect(store.editErrors()).toEqual(errors);
      }

      await open(context);
      expect(store.editErrors()).toEqual([]);
    });

    describe('if the User wants to merge it into one from the list', () => {
      const listed = { ...payee('Rwe'), id: 'p', version: 7 };
      const kept = payee('Rewe');

      it('has them confirm the merge of the two as they are in the list, until they decline', async () => {
        const { store, answerList } = setup();
        store.load();
        await answerList([kept, listed]);

        store.askToMerge(opened, 'Rewe');
        expect(store.offeredMerge()).toEqual({ payee: listed, kept });

        store.declineMerge();
        expect(store.offeredMerge()).toBeUndefined();
        expect(store.mergeErrors()).toEqual([]);
      });

      it.each([
        [
          'has changed since it was opened',
          [kept, { ...listed, version: 9 }],
          'outdated',
        ],
        ['is gone', [kept], 'missing'],
      ])('says so instead if it %s', async (_, payees, reason) => {
        const { store, answerList } = setup();
        store.load();
        await answerList(payees);

        store.askToMerge(opened, 'Rewe');

        expect(store.offeredMerge()).toBeUndefined();
        expect(store.mergeErrors()).toEqual([{ reason }]);
        expect(store.editErrors()).toEqual([]);
      });
    });

    describe('if another payee has the new name', () => {
      const listed = { ...payee('Rwe'), id: 'p', version: 7 };
      const taken = { ...payee('Rewe'), id: 'q', version: 8 };
      const code = 'name.takenByPayee';
      const takenError = {
        reason: 'invalidInput',
        code,
        params: { id: 'q', name: 'Rewe' },
      };

      /** Tries to rename the payee while the list is open, and leaves the request for the current list unanswered. */
      async function rename(params: unknown = takenError.params) {
        const context = setup();
        const { store, http, answerList } = context;
        store.load();
        await answerList([listed]);
        const renamed = store.rename('p', changes);
        http
          .expectOne(renameUrl)
          .flush(
            { errors: [{ pointer: '#/name', code, params }] },
            { status: 400, statusText: 'Bad Request' },
          );
        expect(await renamed).toBe(false);
        return context;
      }

      it('offers to merge the two as they are in the current list, until the User declines', async () => {
        const { store, answerList } = await rename();
        expect(store.offeredMerge()).toBeUndefined();
        const current = { ...listed, transactionCount: 5 };
        await answerList([taken, current]);

        expect(store.offeredMerge()).toEqual({ payee: current, kept: taken });
        expect(store.editErrors()).toEqual([takenError]);

        store.declineMerge();
        expect(store.offeredMerge()).toBeUndefined();
        expect(store.editErrors()).toEqual([takenError]);
        expect(store.mergeErrors()).toEqual([]);
      });

      it.each([
        ['this payee is gone', [taken], 'missing'],
        ['the other one is gone', [listed], 'missing'],
        [
          'this payee has changed',
          [{ ...listed, version: 9 }, taken],
          'outdated',
        ],
        [
          'the other one has a new name',
          [listed, { ...taken, name: 'Edeka' }],
          'outdated',
        ],
      ])('says so instead if %s by then', async (_, payees, reason) => {
        const { store, answerList } = await rename();
        await answerList(payees);

        expect(store.offeredMerge()).toBeUndefined();
        expect(store.mergeErrors()).toEqual([{ reason }]);
        expect(store.editErrors()).toEqual([]);
      });

      it('withdraws the offer when the User saves another name or opens a payee', async () => {
        const { store, http, answerList } = await rename();
        await answerList([listed, taken]);
        void store.rename('p', { ...changes, name: 'Edeka' });
        expect(store.offeredMerge()).toBeUndefined();
        http
          .expectOne(renameUrl)
          .flush(null, { status: 500, statusText: 'Error' });
        await stable();
        expect(store.offeredMerge()).toBeUndefined();

        const again = store.rename('p', changes);
        http.expectOne(renameUrl).flush(
          {
            errors: [{ pointer: '#/name', code, params: takenError.params }],
          },
          { status: 400, statusText: 'Bad Request' },
        );
        await again;
        await answerList([listed, taken]);
        expect(store.offeredMerge()).toBeDefined();
        store.open('p');
        expect(store.offeredMerge()).toBeUndefined();
        TestBed.tick();
        http.expectOne(openedUrl);
      });

      it('offers nothing if the answer does not say which payee it is', async () => {
        const { store } = await rename({});
        TestBed.tick();
        expect(store.offeredMerge()).toBeUndefined();
        expect(store.editErrors()).toHaveLength(1);
      });
    });
  });
});
