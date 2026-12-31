import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { AccountPageStore } from './account-page.store';
import { StartingBalanceStore } from './starting-balance.store';
import {
  OpeningTransaction,
  OrdinaryTransaction,
  ShownTransaction,
  TransactionPageStore,
} from './transaction-page.store';
import { TransactionsStore } from './transactions.store';

const origin = document.location.origin;
const urlOf = (id: string) => `${origin}/api/transactions/${id}`;
const listUrl = `${origin}/api/accounts/1/transactions?timeZone=UTC`;
const groceries: OrdinaryTransaction = {
  id: 'a',
  type: 'ordinary',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -1250,
  date: '2026-12-01',
  title: 'Groceries',
  payee: null,
  otherAccount: null,
  otherSide: null,
  description: null,
  recurringTransaction: null,
  version: 7,
  otherVersion: null,
};
const opening: OpeningTransaction = {
  ...groceries,
  type: 'opening',
  title: null,
};
const conflict = { status: 409, statusText: 'Conflict' };
const noContent = { status: 204, statusText: 'No Content' };

describe('TransactionPageStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TIME_ZONE, useValue: signal('UTC') },
        AccountPageStore,
        TransactionPageStore,
        TransactionsStore,
        StartingBalanceStore,
      ],
    });
    const store = TestBed.inject(TransactionPageStore);
    const http = TestBed.inject(HttpTestingController);
    const answer = async (body: ShownTransaction) => {
      TestBed.tick();
      http.expectOne(urlOf(body.id)).flush(body);
      await stable();
    };
    const expectDeletion = (query = '?version=7') =>
      http.expectOne({
        method: 'DELETE',
        url: `/api/transactions/a${query}`,
      });
    return { store, http, answer, expectDeletion };
  }

  /** The page of the groceries is open. */
  async function setupLoaded() {
    const all = setup();
    all.store.load('a');
    await all.answer(groceries);
    return all;
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the transaction anew with every visit, without showing an earlier one', async () => {
    const { store, answer } = await setupLoaded();
    expect(store.status()).toBe('loaded');
    expect(store.transaction()).toEqual(groceries);

    store.load('a');
    expect(store.status()).toBe('loading');
    expect(store.transaction()).toBeUndefined();
    await answer({ ...groceries, title: 'Bread' });
    expect(store.transaction()?.title).toBe('Bread');

    store.unload();
    expect(store.transaction()).toBeUndefined();
  });

  it('tells a missing transaction apart from one that could not be loaded, and tries again', async () => {
    const { store, http, answer } = setup();
    store.load('a');
    TestBed.tick();
    http
      .expectOne(urlOf('a'))
      .flush(null, { status: 404, statusText: 'Not Found' });
    await stable();
    expect(store.status()).toBe('missing');

    store.load('a');
    TestBed.tick();
    http.expectOne(urlOf('a')).flush(null, { status: 500, statusText: 'Oops' });
    await stable();
    expect(store.status()).toBe('failed');

    store.reload();
    expect(store.status()).toBe('loading');
    await answer(groceries);
    expect(store.transaction()).toEqual(groceries);
  });

  it('asks only for a transaction, whatever the address of the page contains', () => {
    const { store, http } = setup();
    store.load('../health');
    TestBed.tick();
    http.expectOne(urlOf('..%2Fhealth')).flush(null);
  });

  it("deletes a transaction and loads an open Account's page again", async () => {
    const { store, http, expectDeletion } = await setupLoaded();
    TestBed.inject(AccountPageStore).load('1');
    TestBed.tick();
    http.expectOne(listUrl).flush(null);

    const deleted = store.delete(groceries);
    expect(store.busy()).toBe(true);
    expectDeletion().flush(null, noContent);

    expect(await deleted).toBe(true);
    expect(store.busy()).toBe(false);
    TestBed.tick();
    http.expectOne(listUrl).flush(null);
  });

  it('deletes a transfer with the versions of both sides', async () => {
    const { store, expectDeletion } = await setupLoaded();

    const deleted = store.delete({ ...groceries, otherVersion: 8 });
    expectDeletion('?version=7&otherVersion=8').flush(null, noContent);

    expect(await deleted).toBe(true);
  });

  it("deletes an opening transaction as its Account's starting balance", async () => {
    const { store, http, answer } = setup();
    store.load('a');
    await answer(opening);
    const url = '/api/accounts/1/starting-balance?version=7';

    const outdated = store.delete(opening);
    http.expectOne({ method: 'DELETE', url }).flush(null, conflict);
    expect(await outdated).toBe(false);
    await answer({ ...opening, amount: 500, version: 8 });
    expect(store.transaction()?.amount).toBe(500);
    expect(store.deletionError()).toBe('outdated');

    const deleted = store.delete(opening);
    http
      .expectOne({ method: 'DELETE', url })
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await deleted).toBe(true);
  });

  it('tells a failed deletion apart from one without an answer, after which trying again succeeds', async () => {
    const { store, expectDeletion } = await setupLoaded();

    const failed = store.delete(groceries);
    expectDeletion().flush(null, { status: 500, statusText: 'Oops' });
    expect(await failed).toBe(false);
    expect(store.deletionError()).toBe('notDeleted');

    const unanswered = store.delete(groceries);
    expect(store.deletionError()).toBeNull();
    expectDeletion().error(new ProgressEvent('error'));
    expect(await unanswered).toBe(false);
    expect(store.deletionError()).toBe('maybeDeleted');

    const again = store.delete(groceries);
    expectDeletion().flush(null, { status: 404, statusText: 'Not Found' });
    expect(await again).toBe(true);
    expect(store.deletionError()).toBeNull();
  });

  it('loads the current state if the transaction has changed, and says why only once it is there', async () => {
    const { store, answer, expectDeletion } = await setupLoaded();

    const deleted = store.delete(groceries);
    expectDeletion().flush(null, conflict);
    expect(await deleted).toBe(false);
    // The page stays, so that its button keeps the focus.
    expect(store.transaction()).toEqual(groceries);
    expect(store.busy()).toBe(true);
    expect(store.deletionError()).toBeNull();

    const current = { ...groceries, title: 'Bread', version: 8 };
    await answer(current);
    expect(store.transaction()).toEqual(current);
    expect(store.busy()).toBe(false);
    expect(store.deletionError()).toBe('outdated');

    store.load('a');
    await answer(current);
    expect(store.deletionError()).toBeNull();
  });

  it('still says why nothing was deleted if the current state loads only at the second attempt', async () => {
    const { store, http, answer, expectDeletion } = await setupLoaded();
    const deleted = store.delete(groceries);
    expectDeletion().flush(null, conflict);
    await deleted;
    TestBed.tick();
    http.expectOne(urlOf('a')).flush(null, { status: 500, statusText: 'Oops' });
    await stable();
    expect(store.status()).toBe('failed');
    expect(store.transaction()).toBeUndefined();

    store.reload();
    await answer({ ...groceries, version: 8 });

    expect(store.deletionError()).toBe('outdated');
  });

  it("doesn't show on another transaction's page why one wasn't deleted", async () => {
    const { store, answer, expectDeletion } = await setupLoaded();
    const deleted = store.delete(groceries);
    const deletion = expectDeletion();
    store.load('b');
    await answer({ ...groceries, id: 'b' });

    deletion.flush(null, conflict);
    await deleted;

    expect(store.busy()).toBe(false);
    expect(store.deletionError()).toBeNull();
  });

  describe('when its transaction was saved', () => {
    const save = async (http: HttpTestingController) => {
      const saved = TestBed.inject(TransactionsStore).edit('a', {
        accountId: '1',
        amount: -1250,
        date: '2026-12-01',
        title: 'Bread',
        version: 7,
      });
      http
        .expectOne({ method: 'PUT', url: '/api/transactions/a' })
        .flush(null, noContent);
      await saved;
    };
    const bread = { ...groceries, title: 'Bread', version: 8 };

    it('keeps an open page until its new state is there', async () => {
      const { store, http, answer } = await setupLoaded();

      await save(http);

      expect(store.transaction()?.title).toBe('Groceries');
      expect(store.busy()).toBe(true);
      await answer(bread);
      expect(store.transaction()?.title).toBe('Bread');
      expect(store.busy()).toBe(false);
    });

    it('shows a corrected starting balance', async () => {
      const { store, http, answer } = setup();
      store.load('a');
      await answer(opening);

      const saved = TestBed.inject(StartingBalanceStore).editStartingBalance(
        '1',
        { amount: 500, date: '2026-12-01', version: 7 },
      );
      http
        .expectOne({ method: 'PUT', url: '/api/accounts/1/starting-balance' })
        .flush(null, noContent);
      await saved;

      await answer({ ...opening, amount: 500, version: 8 });
      expect(store.transaction()?.amount).toBe(500);
    });

    it('keeps an open page that is already loading again, but drops that answer', async () => {
      const { store, http, answer } = await setupLoaded();
      store.reload();
      TestBed.tick();
      const early = http.expectOne(urlOf('a'));

      await save(http);
      TestBed.tick();

      expect(early.cancelled).toBe(true);
      expect(store.transaction()?.title).toBe('Groceries');
      expect(store.busy()).toBe(true);
      await answer(bread);
      expect(store.transaction()?.title).toBe('Bread');
      expect(store.busy()).toBe(false);
    });

    it("doesn't bring back what it kept if the new state couldn't be loaded", async () => {
      const { store, http, answer } = await setupLoaded();
      store.reload();
      await save(http);
      TestBed.tick();
      http
        .expectOne(urlOf('a'))
        .flush(null, { status: 500, statusText: 'Oops' });
      await stable();
      expect(store.status()).toBe('failed');
      expect(store.transaction()).toBeUndefined();

      store.reload();
      expect(store.transaction()).toBeUndefined();
      await answer(bread);
      expect(store.transaction()?.title).toBe('Bread');
    });

    it('drops an answer that may be from before', async () => {
      const { store, http, answer } = setup();
      store.load('a');
      TestBed.tick();
      const early = http.expectOne(urlOf('a'));

      await save(http);
      TestBed.tick();

      expect(early.cancelled).toBe(true);
      await answer(bread);
      expect(store.transaction()?.title).toBe('Bread');
    });
  });
});
