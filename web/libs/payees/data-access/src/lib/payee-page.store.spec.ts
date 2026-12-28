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
};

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

  it('never lets the ID lead to another endpoint', () => {
    const { store, http } = setup();
    store.load('../accounts');
    TestBed.tick();
    http.expectOne(urlOf('..%2Faccounts'));
  });
});
