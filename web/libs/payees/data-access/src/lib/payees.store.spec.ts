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
  version: 3,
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
  });
});
