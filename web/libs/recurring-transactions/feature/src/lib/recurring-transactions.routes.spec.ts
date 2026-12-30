import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationInitStatus, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TIME_ZONE } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { recurringTransactionsRoutes } from './recurring-transactions.routes';

const origin = document.location.origin;
const createUrl = '/api/accounts/1/recurring-transactions';
const rent = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: null,
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  endDate: null,
  isEnded: false,
};

/** Stands in for the overview, which another domain owns. */
@Component({ template: 'Overview' })
class Overview {}

describe('recurringTransactionsRoutes', () => {
  /** Opens the form and submits it with this title. */
  async function submitForm(title: string) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'recurring-transactions',
            children: recurringTransactionsRoutes,
          },
          { path: '', pathMatch: 'full', component: Overview },
        ]),
        { provide: TIME_ZONE, useValue: signal('Asia/Tokyo') },
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create(
      '/recurring-transactions/new',
    );
    const http = TestBed.inject(HttpTestingController);
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    TestBed.tick();
    http
      .expectOne(`${origin}/api/accounts`)
      .flush({ accounts: [rent.account] });
    http.expectOne(`${origin}/api/payees`).flush({ payees: [] });
    await settle();

    const input = page().querySelector<HTMLInputElement>('input[name=title]');
    if (input) input.value = title;
    page()
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    return {
      http,
      page,
      settle,
      router: TestBed.inject(Router),
      save: http.expectOne({ method: 'POST', url: createUrl }),
    };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('leads to the list, which shows the new one', async () => {
    const { http, page, settle, router, save } = await submitForm('Rent');

    save.flush({ id: 'r' }, { status: 201, statusText: 'Created' });
    await vi.waitFor(() => expect(router.url).toBe('/recurring-transactions'));
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions`)
      .flush({ recurringTransactions: [rent] });
    await settle();

    expect(page().querySelector('tbody')?.textContent).toContain('Rent');
  });

  it('keeps what was entered when it is rejected', async () => {
    const { page, settle, router, save } = await submitForm('Rent');

    save.flush(
      { errors: [{ pointer: '#/amount', code: 'amount.missing', params: {} }] },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();

    expect(router.url).toBe('/recurring-transactions/new');
    expect(page().querySelector('[role=alert]')?.textContent).toContain(
      'Enter an amount.',
    );
    expect(
      page().querySelector<HTMLInputElement>('input[name=title]')?.value,
    ).toBe('Rent');
  });

  it('leaves a User alone who has moved on while it was being saved', async () => {
    const { settle, router, save } = await submitForm('Rent');
    await router.navigateByUrl('/');

    save.flush({ id: 'r' }, { status: 201, statusText: 'Created' });
    await settle();

    expect(router.url).toBe('/');
  });

  /** Goes from the form for a new one to this one's, which is loaded, and submits it with this title. */
  async function edit(
    {
      http,
      page,
      settle,
      router,
      save,
    }: Awaited<ReturnType<typeof submitForm>>,
    id: string,
    title: string,
  ) {
    save.flush(null, { status: 500, statusText: 'Error' });
    await router.navigateByUrl(`/recurring-transactions/${id}/edit`);
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions/${id}`)
      .flush({ ...rent, id, description: null });
    http
      .expectOne(`${origin}/api/accounts`)
      .flush({ accounts: [rent.account] });
    http.expectOne(`${origin}/api/payees`).flush({ payees: [] });
    await settle();
    const input = page().querySelector<HTMLInputElement>('input[name=title]');
    if (input) input.value = title;
    page()
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    return http.expectOne({
      method: 'PUT',
      url: `/api/recurring-transactions/${id}`,
    });
  }

  it('leads from the form for editing to the details, which show the new state', async () => {
    const context = await submitForm('Rent');
    const { http, page, settle, router } = context;

    const save = await edit(context, 'r', 'Flat');
    save.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() =>
      expect(router.url).toBe('/recurring-transactions/r'),
    );
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions/r`)
      .flush({ ...rent, title: 'Flat' });
    await settle();

    expect(page().querySelector('h2')?.textContent).toBe('Flat');
  });

  it('leaves a User alone who has opened another one while the changes were being saved', async () => {
    const context = await submitForm('Rent');
    const { http, settle, router } = context;

    const save = await edit(context, 'r', 'Flat');
    await router.navigateByUrl('/recurring-transactions/s/edit');
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions/s`)
      .flush({ ...rent, id: 's', description: null });
    http
      .expectOne(`${origin}/api/accounts`)
      .flush({ accounts: [rent.account] });
    http.expectOne(`${origin}/api/payees`).flush({ payees: [] });
    await settle();
    save.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(router.url).toBe('/recurring-transactions/s/edit');
  });

  it('leads to the list after deleting one', async () => {
    const { http, page, settle, router, save } = await submitForm('Rent');
    save.flush(null, { status: 500, statusText: 'Error' });
    await router.navigateByUrl('/recurring-transactions/r');
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions/r`)
      .flush({ ...rent, version: 7 });
    await settle();

    page().querySelector('button')?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role=dialog] button')]
      .find(({ textContent }) => textContent?.trim() === 'Delete')
      ?.click();
    await vi.waitFor(() =>
      http
        .expectOne({
          method: 'DELETE',
          url: '/api/recurring-transactions/r?version=7',
        })
        .flush(null, { status: 204, statusText: 'No Content' }),
    );

    await vi.waitFor(() => expect(router.url).toBe('/recurring-transactions'));
    TestBed.tick();
    http
      .expectOne(`${origin}/api/recurring-transactions`)
      .flush({ recurringTransactions: [] });
    await settle();
    expect(page().textContent).toContain('any recurring transactions yet');
  });
});
