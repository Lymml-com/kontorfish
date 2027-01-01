import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { payeesRoutes } from './payees.routes';

const origin = document.location.origin;

const listUrl = `${origin}/api/payees/with-mentions`;
const listed = (id: string, name: string, version: number) => ({
  id,
  name,
  totals: [],
  countedTransactions: 0,
  transactionCount: 2,
  recurringTransactionCount: 1,
  version,
});

describe('payeesRoutes', () => {
  /** Outside the page. */
  const openDialog = () => document.querySelector('[role=dialog]');

  /** Opens the page of the payee "Rwe", which can have changed again by the time the list is loaded. */
  async function open(listedVersion = 7) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/p/edit');
    const http = TestBed.inject(HttpTestingController);
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const answer = async (id: string) => {
      TestBed.tick();
      http
        .expectOne(`${origin}/api/payees/${id}`)
        .flush({ id, name: 'Rwe', version: 7 });
      http.expectOne(listUrl).flush({
        payees: [listed(id, 'Rwe', listedVersion), listed('r', 'Rewe', 8)],
      });
      await settle();
    };
    await answer('p');
    const submit = (form: string) =>
      page()
        .querySelector(`${form} form`)
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
    return {
      http,
      page,
      submit,
      settle,
      answer,
      router: TestBed.inject(Router),
    };
  }

  it("keeps a payee's period in the address, from which Back brings the one before", async () => {
    vi.useFakeTimers({
      now: new Date('2027-01-01T12:00Z'),
      toFake: ['Date'],
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
        { provide: TIME_ZONE, useValue: signal('UTC') },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/p');
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    // The app's first navigation does this, which the harness leaves out.
    router.setUpLocationChangeListener();
    const page = harness.fixture.nativeElement as HTMLElement;
    const field = () => page.querySelector('select');
    const answer = async (from: string | null, to: string | null) => {
      TestBed.tick();
      const sent = http.expectOne(({ url }) =>
        url.endsWith('/api/payees/p/overview'),
      );
      const { params } = sent.request;
      expect([params.get('from'), params.get('to')]).toEqual([from, to]);
      sent.flush({
        id: 'p',
        name: 'Rewe',
        totals: [],
        recurringTransactions: [],
        upcoming: [],
        moreUpcoming: null,
        transactions: [],
        moreTransactions: null,
      });
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const openedAt = (address: string) =>
      vi.waitFor(() => {
        TestBed.tick();
        harness.detectChanges();
        expect(page.textContent).toContain('Loading');
        expect(router.url).toBe(address);
      });
    await answer('2026-01-02', '2027-01-01');
    expect(field()?.value).toBe('last12Months');

    const chosenIn = field();
    if (chosenIn) chosenIn.value = 'thisMonth';
    chosenIn?.dispatchEvent(new Event('change'));
    await openedAt('/payees/p?period=thisMonth');
    // Not a new one, which wouldn't have the focus.
    expect(field()).toBe(chosenIn);
    await answer('2027-01-01', '2027-01-31');

    const december = '/payees/p?period=month&from=2026-12-01&to=2026-12-31';
    const shownName = () => field()?.selectedOptions[0].textContent;
    const back = page.querySelector<HTMLElement>(
      'button[aria-label="Previous period"]',
    );
    back?.focus();
    back?.click();
    await openedAt(december);
    await answer('2026-12-01', '2026-12-31');
    expect(shownName()).toBe('December 2026');
    expect(document.activeElement).toBe(back);

    [...page.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Show all time')
      ?.click();
    await openedAt('/payees/p?period=allTime');
    await answer(null, null);
    expect(field()?.value).toBe('allTime');
    expect(document.activeElement).toBe(field());

    TestBed.inject(Location).back();
    await openedAt(december);
    await answer('2026-12-01', '2026-12-31');
    expect(shownName()).toBe('December 2026');

    TestBed.inject(Location).back();
    await openedAt('/payees/p?period=thisMonth');
    await answer('2027-01-01', '2027-01-31');
    expect(field()?.value).toBe('thisMonth');
  });

  it("loads a payee's page anew with each visit and never shows what an earlier one did", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/p');
    const http = TestBed.inject(HttpTestingController);
    const text = () => harness.fixture.nativeElement.textContent as string;
    const answer = async (id: string, name: string, expenses: number) => {
      TestBed.tick();
      expect(text()).toContain('Loading');
      http
        .expectOne(({ url }) => url === `${origin}/api/payees/${id}/overview`)
        .flush({
          id,
          name,
          totals: [{ currency: 'EUR', expenses, income: 0 }],
          recurringTransactions: [],
          upcoming: [],
          moreUpcoming: null,
          transactions: [],
          moreTransactions: null,
        });
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await answer('p', 'Rewe', 1290);
    expect(text()).toContain('Rewe');
    expect(text()).toContain('12.90');

    await harness.navigateByUrl('/payees/q');
    expect(text()).not.toContain('Rewe');
    await answer('q', 'Edeka', 500);
    expect(text()).toContain('Edeka');

    await harness.navigateByUrl('/payees');
    http.expectOne(({ url }) => url === listUrl).flush({ payees: [] });
    await harness.navigateByUrl('/payees/q');
    expect(text()).not.toContain('Edeka');
    await answer('q', 'Edeka', 700);
    expect(text()).toContain('7.00');
  });

  it('has a page for the unknown payee, which no longer has on the next visit what has got a payee', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/unknown');
    const http = TestBed.inject(HttpTestingController);
    const text = () => harness.fixture.nativeElement.textContent as string;
    const answer = async (titles: string[]) => {
      TestBed.tick();
      http
        .expectOne(({ url }) => url === `${origin}/api/payees/unknown/overview`)
        .flush({
          exists: titles.length > 0,
          totals: [],
          recurringTransactions: [],
          upcoming: titles.map((title) => ({
            id: title,
            date: '2027-01-02',
            amount: -1290,
            title,
            account: { id: 'a', name: 'Wallet', currency: 'EUR' },
            recurringTransactionId: null,
          })),
          moreUpcoming: null,
          transactions: [],
          moreTransactions: null,
        });
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await answer(['Groceries']);
    expect(text()).toContain('Unknown payee');
    expect(text()).toContain('Groceries');

    await harness.navigateByUrl('/payees');
    http.expectOne(({ url }) => url === listUrl).flush({ payees: [] });
    await harness.navigateByUrl('/payees/unknown');
    expect(text()).not.toContain('Groceries');
    await answer([]);
    expect(text()).toContain('All expenses and income have a payee');
  });

  it("can't edit the unknown payee", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees/unknown/edit');
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne(`${origin}/api/payees/unknown`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    http.expectOne(listUrl).flush({ payees: [] });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(harness.fixture.nativeElement.textContent).toContain(
      'Payee not found',
    );
  });

  it('keeps the period from the list to a payee, to its form and back to the list', async () => {
    vi.useFakeTimers({
      now: new Date('2027-01-01T12:00Z'),
      toFake: ['Date'],
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payees', children: payeesRoutes }]),
        provideTranslations(() => 'en', sharedTranslations),
        { provide: TIME_ZONE, useValue: signal('UTC') },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create('/payees');
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const page = harness.fixture.nativeElement as HTMLElement;
    const respond = async (url: string, body: object, from?: string) => {
      const sent = await vi.waitFor(() => {
        TestBed.tick();
        return http.expectOne((request) => request.url === url);
      });
      expect(sent.request.params.get('from')).toBe(from ?? null);
      sent.flush(body);
    };
    const answer = async (...response: Parameters<typeof respond>) => {
      await respond(...response);
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const follow = (text: string) =>
      [...page.querySelectorAll('a')]
        .find((link) => link.textContent?.trim() === text)
        ?.click();
    const list = {
      payees: [listed('p', 'Rwe', 7)],
      unknownPayee: { totals: [], countedTransactions: 0 },
    };
    const overview = {
      id: 'p',
      name: 'Rwe',
      totals: [],
      recurringTransactions: [],
      upcoming: [],
      moreUpcoming: null,
      transactions: [],
      moreTransactions: null,
    };
    await answer(listUrl, list, '2026-01-02');

    const field = page.querySelector('select');
    if (field) field.value = 'previousMonth';
    field?.dispatchEvent(new Event('change'));
    await answer(listUrl, list, '2026-12-01');
    expect(router.url).toBe('/payees?period=previousMonth');
    // Not a new one, which wouldn't have the focus.
    expect(page.querySelector('select')).toBe(field);

    follow('Rwe');
    const overviewUrl = `${origin}/api/payees/p/overview`;
    await answer(overviewUrl, overview, '2026-12-01');
    expect(router.url).toBe('/payees/p?period=previousMonth');
    follow('Go to your payees');
    await answer(listUrl, list, '2026-12-01');
    expect(router.url).toBe('/payees?period=previousMonth');

    follow('Unknown payee');
    const { id: _id, name: _name, ...sections } = overview;
    await answer(
      `${origin}/api/payees/unknown/overview`,
      { ...sections, exists: true },
      '2026-12-01',
    );
    expect(router.url).toBe('/payees/unknown?period=previousMonth');
    follow('Go to your payees');
    await answer(listUrl, list, '2026-12-01');
    expect(router.url).toBe('/payees?period=previousMonth');

    follow('Rwe');
    await answer(overviewUrl, overview, '2026-12-01');
    follow('Edit payee');
    await respond(`${origin}/api/payees/p`, {
      id: 'p',
      name: 'Rwe',
      version: 7,
    });
    // The merge needs no totals.
    await answer(listUrl, list);
    follow('Cancel');
    await answer(listUrl, list, '2026-12-01');
    expect(router.url).toBe('/payees?period=previousMonth');

    await harness.navigateByUrl('/payees/p/edit?period=previousMonth');
    await respond(`${origin}/api/payees/p`, {
      id: 'p',
      name: 'Rwe',
      version: 7,
    });
    await answer(listUrl, list);
    page
      .querySelector('kf-payee-form form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    http
      .expectOne({ method: 'PUT' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() =>
      expect(router.url).toBe('/payees?period=previousMonth'),
    );
    await answer(listUrl, list, '2026-12-01');
  });

  /** Opens the page and submits its form with this name. */
  async function rename(name: string) {
    const opened = await open();
    const input = () =>
      opened.page().querySelector<HTMLInputElement>('input[name=name]');
    const field = input();
    if (field) field.value = name;
    opened.submit('kf-payee-form');
    const save = opened.http.expectOne({ method: 'PUT', url: '/api/payees/p' });
    expect(save.request.body).toEqual({ name, version: 7 });
    return { ...opened, input, save };
  }

  /** Opens the page, chooses to merge the payee into "Rewe" and answers the confirmation. */
  async function merge(answer: 'Merge' | 'Cancel') {
    const opened = await open();
    const { http, page, submit, settle } = opened;
    const choice = () =>
      page().querySelector<HTMLSelectElement>('select[name=kept]');
    const field = choice();
    if (field) field.value = 'r';
    submit('kf-payee-merge');
    await settle();
    const dialog = openDialog();
    expect(dialog?.textContent).toContain('Merge “Rwe” into “Rewe”?');
    http.expectNone({ method: 'POST' });
    [...(dialog?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.trim() === answer)
      ?.click();
    await vi.waitFor(async () => {
      await settle();
      expect(openDialog()).toBeNull();
    });
    return { ...opened, choice };
  }

  /** Answers the request for the list after a change. */
  async function answerList(
    { http, settle }: Awaited<ReturnType<typeof open>>,
    payees: unknown[],
  ) {
    TestBed.tick();
    http.expectOne(({ url }) => url === listUrl).flush({ payees });
    await settle();
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('leads from the form to the list, which shows the new name', async () => {
    const opened = await rename('Rewe Markt');
    const { page, router, save } = opened;

    save.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(router.url).toBe('/payees'));
    await answerList(opened, [listed('p', 'Rewe Markt', 9)]);

    expect(page().querySelector('tbody')?.textContent).toContain('Rewe Markt');
  });

  it('leads from a confirmed merge to the list, which has only the kept payee', async () => {
    const opened = await merge('Merge');
    const { http, page, router } = opened;

    const request = http.expectOne({
      method: 'POST',
      url: '/api/payees/p/merge',
    });
    expect(request.request.body).toEqual({
      keptPayeeId: 'r',
      version: 7,
      keptVersion: 8,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(router.url).toBe('/payees'));
    await answerList(opened, [listed('r', 'Rewe', 8)]);

    expect(page().querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('changes nothing when a merge is cancelled', async () => {
    const { http, choice, router } = await merge('Cancel');

    http.expectNone({ method: 'POST' });
    expect(router.url).toBe('/payees/p/edit');
    expect(choice()?.value).toBe('r');
  });

  it("doesn't ask to confirm a merge if the payee has changed since it was opened", async () => {
    const { page, submit, settle } = await open(9);
    const choice = page().querySelector<HTMLSelectElement>('select[name=kept]');
    if (choice) choice.value = 'r';
    submit('kf-payee-merge');
    await settle();

    expect(openDialog()).toBeNull();
    expect(
      page().querySelector('kf-payee-merge [role=alert]')?.textContent,
    ).toContain('One of the two payees has been changed in the meantime');
  });

  /** Renames the payee to "rewe", which "Rewe" already is, and answers with the list as it is by then. */
  async function renameToTaken(payees: unknown[]) {
    const opened = await rename('rewe');
    const params = { id: 'r', name: 'Rewe' };
    opened.save.flush(
      { errors: [{ pointer: '#/name', code: 'name.takenByPayee', params }] },
      { status: 400, statusText: 'Bad Request' },
    );
    await vi.waitFor(() => answerList(opened, payees));
    return opened;
  }

  it('leads from a taken name over the confirmed merge to the list', async () => {
    const opened = await renameToTaken([
      { ...listed('p', 'Rwe', 7), transactionCount: 4 },
      listed('r', 'Rewe', 9),
    ]);
    const { http, page, router } = opened;
    const dialog = openDialog();
    expect(dialog?.textContent).toContain('Merge “Rwe” into “Rewe”?');
    expect(dialog?.textContent).toContain('4 transactions');
    http.expectNone({ method: 'POST' });

    [...(dialog?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.trim() === 'Merge')
      ?.click();
    await opened.settle();
    const request = http.expectOne({
      method: 'POST',
      url: '/api/payees/p/merge',
    });
    expect(request.request.body).toEqual({
      keptPayeeId: 'r',
      version: 7,
      keptVersion: 9,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(router.url).toBe('/payees'));
    await answerList(opened, [listed('r', 'Rewe', 9)]);
  });

  it('says so and keeps the name if the payee that has it is gone', async () => {
    const { page, input } = await renameToTaken([listed('p', 'Rwe', 7)]);

    expect(openDialog()).toBeNull();
    expect(page().querySelector('[role=alert]')?.textContent).toContain(
      "one of the two payees doesn't exist any more",
    );
    expect(input()?.value).toBe('rewe');
  });

  it.each([
    [404, "one of the two payees doesn't exist any more"],
    [409, 'One of the two payees has been changed in the meantime'],
  ])('says why nothing was merged after a %i', async (status, message) => {
    const { http, page, settle, choice, router } = await merge('Merge');

    http
      .expectOne({ method: 'POST' })
      .flush(null, { status, statusText: 'Error' });
    await settle();

    expect(router.url).toBe('/payees/p/edit');
    expect(
      page().querySelector('kf-payee-merge [role=alert]')?.textContent,
    ).toContain(message);
    expect(page().querySelector('kf-payee-form [role=alert]')).toBeNull();
    expect(choice()?.value).toBe('r');
  });

  it.each([
    [404, "doesn't exist any more"],
    [409, 'has been changed in the meantime'],
  ])('keeps what was entered after a %i', async (status, message) => {
    const { page, input, settle, router, save } = await rename('Rewe');

    save.flush(null, { status, statusText: 'Error' });
    await settle();

    expect(router.url).toBe('/payees/p/edit');
    expect(page().querySelector('[role=alert]')?.textContent).toContain(
      message,
    );
    expect(input()?.value).toBe('Rewe');
  });

  it('leaves a User alone who has opened another payee while it was being saved', async () => {
    const opened = await rename('Rewe');
    const { answer, router, save } = opened;
    await router.navigateByUrl('/payees/q/edit');
    await answer('q');

    save.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => answerList(opened, [listed('p', 'Rewe', 9)]));

    expect(router.url).toBe('/payees/q/edit');
  });
});
