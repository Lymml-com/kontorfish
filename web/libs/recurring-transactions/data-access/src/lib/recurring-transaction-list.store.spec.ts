import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';

const listUrl = `${document.location.origin}/api/recurring-transactions`;
const listedRent = { id: 'r', title: 'Rent' };

describe('RecurringTransactionListStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        RecurringTransactionListStore,
      ],
    });
    const store = TestBed.inject(RecurringTransactionListStore);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    const answerList = async (recurringTransactions: unknown[]) => {
      TestBed.tick();
      http.expectOne(listUrl).flush({ recurringTransactions });
      await stable();
    };
    return { store, http, answerList };
  }

  describe('against the API', () => {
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
  });

  it('gives up loading after 5 seconds', async () => {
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
      ],
    });
    const store = TestBed.inject(RecurringTransactionListStore);
    store.load();
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.status()).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('failed');
  });
});
