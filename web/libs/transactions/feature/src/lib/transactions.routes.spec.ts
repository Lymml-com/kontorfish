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
import { transactionsRoutes } from './transactions.routes';

const origin = document.location.origin;
const wallet = { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', type: 'creditCard', currency: 'EUR' };
const coffee = {
  id: 'a',
  type: 'ordinary',
  date: '2026-12-01',
  amount: -350,
  title: 'Coffee',
  payee: null,
};

describe('transactionsRoutes', () => {
  /** Opens the form for a new transaction of the Wallet. */
  async function openForm() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(transactionsRoutes),
        { provide: TIME_ZONE, useValue: signal('Asia/Tokyo') },
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create(
      '/accounts/1/transactions/new',
    );
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const title = () =>
      page().querySelector<HTMLInputElement>('input[name=title]');
    const submit = (text: string) => {
      const input = title();
      if (input) input.value = text;
      page()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    /** Answers the request for a form's Account. */
    const answerForm = async (account: { id: string }) => {
      TestBed.tick();
      http.expectOne(`${origin}/api/accounts/${account.id}`).flush(account);
      await settle();
    };
    const answerList = async (account: { id: string }, balance: number) => {
      TestBed.tick();
      http
        .expectOne({
          method: 'GET',
          url: `${origin}/api/accounts/${account.id}/transactions?timeZone=Asia/Tokyo`,
        })
        .flush({
          account: {
            ...account,
            balance,
            projectedBalance: null,
            hasStartingBalance: false,
          },
          upcoming: [],
          transactions: balance ? [coffee] : [],
        });
      await settle();
    };
    const answerTransaction = async (transaction: { id: string }) => {
      TestBed.tick();
      http
        .expectOne({
          method: 'GET',
          url: `${origin}/api/transactions/${transaction.id}`,
        })
        .flush({ ...transaction, account: wallet, description: null });
      await settle();
    };
    const expectSave = () =>
      http.expectOne({ method: 'POST', url: '/api/accounts/1/transactions' });
    await answerForm(wallet);
    return {
      router,
      page,
      title,
      submit,
      settle,
      answerForm,
      answerList,
      answerTransaction,
      expectSave,
      http,
    };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("leads back to the Account's page, which shows the transaction and the balance", async () => {
    const { router, page, submit, answerList, expectSave } = await openForm();

    submit('Coffee');
    expectSave().flush({ id: 'a' });
    await vi.waitFor(() => expect(router.url).toBe('/accounts/1'));
    await answerList(wallet, -350);

    expect(page().querySelector('tbody')?.textContent).toContain('Coffee');
    expect(page().querySelector('dd')?.textContent).toContain('-€');
  });

  it("never shows an earlier visit's transactions when the page is opened again", async () => {
    const { router, page, answerList, answerForm } = await openForm();
    await router.navigateByUrl('/accounts/1');
    await answerList(wallet, -350);
    expect(page().textContent).toContain('Coffee');

    await router.navigateByUrl('/accounts/2');
    TestBed.tick();
    expect(page().textContent).toContain('Loading');
    expect(page().textContent).not.toContain('Coffee');
    await answerList(visa, 0);

    await router.navigateByUrl('/accounts/1/transactions/new');
    await answerForm(wallet);
    await router.navigateByUrl('/accounts/1');
    TestBed.tick();
    expect(page().textContent).not.toContain('Coffee');
    await answerList(wallet, 0);
  });

  it("leads back to the Account's page after editing a transaction", async () => {
    const { router, page, http, submit, answerList, answerTransaction } =
      await openForm();
    await router.navigateByUrl('/accounts/1/transactions/a/edit');
    await answerTransaction(coffee);

    submit('Espresso');
    http
      .expectOne({ method: 'PUT', url: '/api/transactions/a' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(router.url).toBe('/accounts/1'));
    await answerList(wallet, -350);

    expect(page().querySelector('tbody')?.textContent).toContain('Coffee');
  });

  it("leaves a User alone who has opened another transaction's form while one was being saved", async () => {
    const { router, http, title, submit, settle, answerTransaction } =
      await openForm();
    await router.navigateByUrl('/accounts/1/transactions/a/edit');
    await answerTransaction(coffee);
    submit('Espresso');
    const save = http.expectOne({ method: 'PUT', url: '/api/transactions/a' });
    await router.navigateByUrl('/accounts/1/transactions/b/edit');
    await answerTransaction({ ...coffee, id: 'b', title: 'Tea' });
    expect(title()?.value).toBe('Tea');

    save.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(router.url).toBe('/accounts/1/transactions/b/edit');
  });

  it('keeps what was entered when the transaction is rejected', async () => {
    const { router, page, title, submit, settle, expectSave } =
      await openForm();

    submit('Coffee');
    expectSave().flush(
      { errors: [{ pointer: '#/amount', code: 'amount.missing', params: {} }] },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();

    expect(router.url).toBe('/accounts/1/transactions/new');
    expect(page().querySelector('[role=alert]')?.textContent).toContain(
      'Enter an amount.',
    );
    expect(title()?.value).toBe('Coffee');
  });

  it("leaves a User alone who has opened another Account's form while the transaction was being saved", async () => {
    const { router, title, submit, settle, answerForm, expectSave } =
      await openForm();
    submit('Coffee');
    const save = expectSave();
    await router.navigateByUrl('/accounts/2/transactions/new');
    await answerForm(visa);
    expect(title()?.value).toBe('');

    save.flush({ id: 'a' });
    await settle();

    expect(router.url).toBe('/accounts/2/transactions/new');
  });
});
