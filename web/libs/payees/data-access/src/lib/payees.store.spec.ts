import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LANGUAGE } from '@kontorfish/shared/data-access';
import { PayeesStore } from './payees.store';

const listUrl = `${document.location.origin}/api/payees/with-mentions`;
const payee = (name: string) => ({
  id: name,
  name,
  transactionCount: 2,
  recurringTransactionCount: 1,
});

describe('PayeesStore', () => {
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LANGUAGE, useValue: 'de' },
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
    return { store, http, answerList };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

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
});
