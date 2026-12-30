import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';
import { RecurringTransactionPageStore } from './recurring-transaction-page.store';
import { RecurringTransactionsStore } from './recurring-transactions.store';

const origin = document.location.origin;
const urlOf = (id: string) => `${origin}/api/recurring-transactions/${id}`;
const listUrl = `${origin}/api/recurring-transactions`;
const rent = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: null,
  otherAccount: null,
  description: null,
  intervalCount: 1,
  intervalUnit: 'months' as const,
  nextDate: '2027-01-31',
  endDate: null,
  version: 7,
};
const conflict = { status: 409, statusText: 'Conflict' };
const noContent = { status: 204, statusText: 'No Content' };

describe('RecurringTransactionPageStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TIME_ZONE, useValue: signal('UTC') },
        RecurringTransactionListStore,
        RecurringTransactionPageStore,
        RecurringTransactionsStore,
      ],
    });
    const store = TestBed.inject(RecurringTransactionPageStore);
    const http = TestBed.inject(HttpTestingController);
    const answer = async (body: typeof rent) => {
      TestBed.tick();
      http.expectOne(urlOf(body.id)).flush(body);
      await stable();
    };
    const expectDeletion = () =>
      http.expectOne({
        method: 'DELETE',
        url: '/api/recurring-transactions/r?version=7',
      });
    return { store, http, answer, expectDeletion };
  }

  /** The page of the rent is open. */
  async function setupLoaded() {
    const all = setup();
    all.store.load('r');
    await all.answer(rent);
    return all;
  }

  afterEach(() =>
    TestBed.inject(HttpTestingController, null, { optional: true })?.verify(),
  );

  it('loads the recurring transaction anew with every visit, without showing an earlier one', async () => {
    const { store, answer } = await setupLoaded();
    expect(store.status()).toBe('loaded');
    expect(store.recurringTransaction()).toEqual(rent);

    store.load('r');
    expect(store.status()).toBe('loading');
    expect(store.recurringTransaction()).toBeUndefined();
    await answer({ ...rent, title: 'Flat' });
    expect(store.recurringTransaction()?.title).toBe('Flat');

    store.unload();
    expect(store.recurringTransaction()).toBeUndefined();
  });

  it('tells a missing recurring transaction apart from one that could not be loaded, and tries again', async () => {
    const { store, http, answer } = setup();
    store.load('r');
    TestBed.tick();
    http
      .expectOne(urlOf('r'))
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.status()).toBe('missing');

    store.load('r');
    TestBed.tick();
    http.expectOne(urlOf('r')).flush(null, { status: 500, statusText: 'Oops' });
    await stable();
    expect(store.status()).toBe('failed');

    store.reload();
    expect(store.status()).toBe('loading');
    await answer(rent);
    expect(store.recurringTransaction()).toEqual(rent);
  });

  it('asks only for a recurring transaction, whatever the address of the page contains', () => {
    const { store, http } = setup();
    store.load('../health');
    TestBed.tick();
    http.expectOne(urlOf('..%2Fhealth')).flush(null);
  });

  it('deletes it and loads an open list again', async () => {
    const { store, http, expectDeletion } = await setupLoaded();
    TestBed.inject(RecurringTransactionListStore).load();
    TestBed.tick();
    http.expectOne(listUrl).flush(null);

    const deleted = store.delete(rent);
    expect(store.busy()).toBe(true);
    expectDeletion().flush(null, noContent);

    expect(await deleted).toBe(true);
    expect(store.busy()).toBe(false);
    TestBed.tick();
    http.expectOne(listUrl).flush(null);
  });

  it('tells a failed deletion apart from one without an answer, after which trying again succeeds', async () => {
    const { store, expectDeletion } = await setupLoaded();

    const failed = store.delete(rent);
    expectDeletion().flush(null, { status: 500, statusText: 'Oops' });
    expect(await failed).toBe(false);
    expect(store.deletionError()).toBe('notDeleted');

    const unanswered = store.delete(rent);
    expect(store.deletionError()).toBeNull();
    expectDeletion().error(new ProgressEvent('error'));
    expect(await unanswered).toBe(false);
    expect(store.deletionError()).toBe('maybeDeleted');

    const again = store.delete(rent);
    expectDeletion().flush(null, { status: 404, statusText: 'Not Found' });
    expect(await again).toBe(true);
    expect(store.deletionError()).toBeNull();
  });

  it('loads the current state if it has changed, and says why only once it is there', async () => {
    const { store, answer, expectDeletion } = await setupLoaded();

    const deleted = store.delete(rent);
    expectDeletion().flush(null, conflict);
    expect(await deleted).toBe(false);
    // The page stays, so that its button keeps the focus.
    expect(store.recurringTransaction()).toEqual(rent);
    expect(store.busy()).toBe(true);
    expect(store.deletionError()).toBeNull();

    const current = { ...rent, title: 'Flat', version: 8 };
    await answer(current);
    expect(store.recurringTransaction()).toEqual(current);
    expect(store.busy()).toBe(false);
    expect(store.deletionError()).toBe('outdated');

    store.load('r');
    await answer(current);
    expect(store.deletionError()).toBeNull();
  });

  it('still says why nothing was deleted if the current state loads only at the second attempt', async () => {
    const { store, http, answer, expectDeletion } = await setupLoaded();
    const deleted = store.delete(rent);
    expectDeletion().flush(null, conflict);
    await deleted;
    TestBed.tick();
    http.expectOne(urlOf('r')).flush(null, { status: 500, statusText: 'Oops' });
    await stable();
    expect(store.status()).toBe('failed');
    expect(store.recurringTransaction()).toBeUndefined();

    store.reload();
    await answer({ ...rent, version: 8 });

    expect(store.deletionError()).toBe('outdated');
  });

  it("doesn't show on another one's page why one wasn't deleted", async () => {
    const { store, answer, expectDeletion } = await setupLoaded();
    const deleted = store.delete(rent);
    const deletion = expectDeletion();
    store.load('b');
    await answer({ ...rent, id: 'b' });

    deletion.flush(null, conflict);
    await deleted;

    expect(store.busy()).toBe(false);
    expect(store.deletionError()).toBeNull();
  });

  it('forgets why it was not deleted when it is edited', async () => {
    const { store, expectDeletion } = await setupLoaded();
    const deleted = store.delete(rent);
    expectDeletion().flush(null, { status: 500, statusText: 'Oops' });
    await deleted;

    store.forgetDeletion();

    expect(store.deletionError()).toBeNull();
    expect(store.recurringTransaction()).toEqual(rent);
  });

  describe('when its changes were saved', () => {
    const save = async (http: HttpTestingController) => {
      const saved = TestBed.inject(RecurringTransactionsStore).edit('r', {
        accountId: '1',
        amount: -120000,
        title: 'Flat',
        intervalCount: 1,
        intervalUnit: 'months',
        nextDate: '2027-01-31',
        endDate: null,
        version: 7,
      });
      http
        .expectOne({ method: 'PUT', url: '/api/recurring-transactions/r' })
        .flush(null, noContent);
      await saved;
    };
    const flat = { ...rent, title: 'Flat', version: 8 };

    it('keeps an open page until its new state is there', async () => {
      const { store, http, answer } = await setupLoaded();

      await save(http);

      expect(store.recurringTransaction()?.title).toBe('Rent');
      expect(store.busy()).toBe(true);
      await answer(flat);
      expect(store.recurringTransaction()?.title).toBe('Flat');
      expect(store.busy()).toBe(false);
    });

    it('keeps an open page that is already loading again, but drops that answer', async () => {
      const { store, http, answer } = await setupLoaded();
      store.reload();
      TestBed.tick();
      const early = http.expectOne(urlOf('r'));

      await save(http);
      TestBed.tick();

      expect(early.cancelled).toBe(true);
      expect(store.recurringTransaction()?.title).toBe('Rent');
      expect(store.busy()).toBe(true);
      await answer(flat);
      expect(store.recurringTransaction()?.title).toBe('Flat');
      expect(store.busy()).toBe(false);
    });

    it("doesn't bring back what it kept if the new state couldn't be loaded", async () => {
      const { store, http, answer } = await setupLoaded();
      store.reload();
      await save(http);
      TestBed.tick();
      http
        .expectOne(urlOf('r'))
        .flush(null, { status: 500, statusText: 'Oops' });
      await stable();
      expect(store.status()).toBe('failed');
      expect(store.recurringTransaction()).toBeUndefined();

      store.reload();
      expect(store.recurringTransaction()).toBeUndefined();
      await answer(flat);
      expect(store.recurringTransaction()?.title).toBe('Flat');
    });

    it('drops an answer that may be from before', async () => {
      const { store, http, answer } = setup();
      store.load('r');
      TestBed.tick();
      const early = http.expectOne(urlOf('r'));

      await save(http);
      TestBed.tick();

      expect(early.cancelled).toBe(true);
      await answer(flat);
      expect(store.recurringTransaction()?.title).toBe('Flat');
    });
  });

  it('gives up deleting after 10 seconds', async () => {
    // The timeout lives in Angular's fetch backend, so this test goes through fetch itself.
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () =>
              reject(init.signal?.reason),
            ),
          ),
      ),
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withFetch()),
        RecurringTransactionListStore,
        RecurringTransactionPageStore,
      ],
    });
    const store = TestBed.inject(RecurringTransactionPageStore);
    const deleted = store.delete(rent);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(store.busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await deleted).toBe(false);
    expect(store.deletionError()).toBe('maybeDeleted');
  });
});
