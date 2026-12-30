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
import { transactionsRoutes } from './transactions.routes';

const origin = document.location.origin;
const wallet = { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', type: 'creditCard', currency: 'EUR' };
const accounts = [wallet, visa].map((account) => ({
  ...account,
  balance: 0,
  projectedBalance: null,
}));

/** Stands in for the overview, which another domain owns. */
@Component({ template: 'Overview' })
class Overview {}
const coffee = {
  id: 'a',
  type: 'ordinary',
  date: '2026-12-01',
  amount: -350,
  title: 'Coffee' as string | null,
  payee: null,
  otherAccount: null as { id: string; name: string } | null,
  version: 1,
  otherVersion: null as number | null,
};

describe('transactionsRoutes', () => {
  /** Opens the form for a new transaction, by default the Wallet's. */
  async function openForm(url = '/accounts/1/transactions/new') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          ...transactionsRoutes,
          { path: '', pathMatch: 'full', component: Overview },
        ]),
        { provide: TIME_ZONE, useValue: signal('Asia/Tokyo') },
        provideTranslations(() => 'en', sharedTranslations),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const harness = await RouterTestingHarness.create(url);
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const page = () => harness.fixture.nativeElement as HTMLElement;
    const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
    /** Where the form is. */
    const place = () => dialog() ?? page();
    const title = () =>
      place().querySelector<HTMLInputElement>('input[name=title]');
    const submit = (text: string) => {
      const input = title();
      if (input) input.value = text;
      place()
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    const choose = (name: string) => {
      const select = place().querySelector<HTMLSelectElement>('select');
      const option = [...(select?.options ?? [])].find(
        ({ text }) => text.trim() === name,
      );
      if (!select || !option) throw new Error(`No Account ${name}`);
      select.value = option.value;
      select.dispatchEvent(new Event('change'));
    };
    /** Answers the requests for the Accounts to choose from and the payees to suggest. */
    const answerAccounts = async () => {
      TestBed.tick();
      http.expectOne(`${origin}/api/accounts`).flush({ accounts });
      http.expectOne(`${origin}/api/payees`).flush({ payees: [] });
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
    const flushTransaction = (transaction: typeof coffee, account = wallet) => {
      TestBed.tick();
      http
        .expectOne({
          method: 'GET',
          url: `${origin}/api/transactions/${transaction.id}`,
        })
        .flush({ ...transaction, account, description: null });
    };
    /** Answers the request of a transaction's page. */
    const answerDetails = async (
      transaction: typeof coffee,
      account = wallet,
    ) => {
      flushTransaction(transaction, account);
      await settle();
    };
    /** Opens a transaction's page and there the dialog with its form. */
    const edit = async (transaction: typeof coffee) => {
      await router.navigateByUrl(`/transactions/${transaction.id}`);
      await answerDetails(transaction);
      [...page().querySelectorAll('button')]
        .find(({ textContent }) => textContent?.includes('Edit'))
        ?.click();
      await answerAccounts();
    };
    const expectSave = (accountId = '1') =>
      http.expectOne({
        method: 'POST',
        url: `/api/accounts/${accountId}/transactions`,
      });
    await answerAccounts();
    return {
      router,
      page,
      title,
      submit,
      choose,
      settle,
      answerAccounts,
      answerList,
      answerDetails,
      dialog,
      edit,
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
    const { router, page, answerList, answerAccounts } = await openForm();
    await router.navigateByUrl('/accounts/1');
    await answerList(wallet, -350);
    expect(page().textContent).toContain('Coffee');

    await router.navigateByUrl('/accounts/2');
    TestBed.tick();
    expect(page().textContent).toContain('Loading');
    expect(page().textContent).not.toContain('Coffee');
    await answerList(visa, 0);

    await router.navigateByUrl('/accounts/1/transactions/new');
    await answerAccounts();
    await router.navigateByUrl('/accounts/1');
    TestBed.tick();
    expect(page().textContent).not.toContain('Coffee');
    await answerList(wallet, 0);
  });

  it('shows the new state after editing a transaction', async () => {
    const { page, http, submit, dialog, answerDetails, edit } =
      await openForm();
    await edit(coffee);

    submit('Espresso');
    http
      .expectOne({ method: 'PUT', url: '/api/transactions/a' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(dialog()).toBeNull());
    await answerDetails({ ...coffee, title: 'Espresso' });

    expect(page().querySelector('h2')?.textContent).toBe('Espresso');
  });

  it("leaves a User alone who has opened another transaction's form while one was being saved", async () => {
    const { http, title, submit, settle, dialog, answerDetails, edit } =
      await openForm();
    const tea = { ...coffee, id: 'b', title: 'Tea' };
    await edit(coffee);
    submit('Espresso');
    const save = http.expectOne({ method: 'PUT', url: '/api/transactions/a' });
    await edit(tea);

    save.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    // The page behind can't tell that the change wasn't about its transaction.
    await answerDetails(tea);

    expect(dialog()).not.toBeNull();
    expect(title()?.value).toBe('Tea');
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
    const { router, title, submit, settle, answerAccounts, expectSave } =
      await openForm();
    submit('Coffee');
    const save = expectSave();
    await router.navigateByUrl('/accounts/2/transactions/new');
    await answerAccounts();
    expect(title()?.value).toBe('');

    save.flush({ id: 'a' });
    await settle();

    expect(router.url).toBe('/accounts/2/transactions/new');
  });

  it('records a transaction from the overview in the chosen Account, and leads back to the overview', async () => {
    const { router, page, submit, choose, expectSave } =
      await openForm('/transactions/new');
    expect(page().querySelector('select')?.value).toBe('1');

    choose('Visa');
    submit('Coffee');
    expectSave('2').flush({ id: 'a' });

    await vi.waitFor(() => expect(router.url).toBe('/'));
  });

  it("leads back to the Account's page that the form was opened from, also if another Account was chosen", async () => {
    const { router, submit, choose, expectSave } = await openForm();

    choose('Visa');
    submit('Coffee');
    expectSave('2').flush({ id: 'a' });

    await vi.waitFor(() => expect(router.url).toBe('/accounts/1'));
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne(`${origin}/api/accounts/1/transactions?timeZone=Asia/Tokyo`)
      .flush({ account: { ...accounts[0] }, upcoming: [], transactions: [] });
  });

  it('moves a transaction to another Account and shows it there', async () => {
    const { router, page, http, submit, choose, dialog, answerDetails, edit } =
      await openForm();
    await edit(coffee);

    choose('Visa');
    submit('Coffee');
    const save = http.expectOne({ method: 'PUT', url: '/api/transactions/a' });
    expect(save.request.body.accountId).toBe('2');
    save.flush(null, { status: 204, statusText: 'No Content' });

    await vi.waitFor(() => expect(dialog()).toBeNull());
    await answerDetails(coffee, visa);
    expect(router.url).toBe('/transactions/a');
    expect(page().querySelector('dl')?.textContent).toContain('Visa');
  });

  it("leads to the page of the transaction's Account after deleting it", async () => {
    const { router, http, settle, page, answerList, answerDetails } =
      await openForm();
    await router.navigateByUrl('/transactions/a');
    await answerDetails(coffee, visa);

    [...page().querySelectorAll('button')]
      .find(({ textContent }) => textContent?.includes('Delete'))
      ?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('[role=dialog] button')]
      .find(({ textContent }) => textContent?.trim() === 'Delete')
      ?.click();
    await vi.waitFor(() =>
      http
        .expectOne({ method: 'DELETE', url: '/api/transactions/a?version=1' })
        .flush(null, { status: 204, statusText: 'No Content' }),
    );

    await vi.waitFor(() => expect(router.url).toBe('/accounts/2'));
    await answerList(visa, 0);
  });

  it('edits a transfer with the versions and Accounts of both sides', async () => {
    const { http, submit, dialog, answerDetails, edit } = await openForm();
    const transfer = {
      ...coffee,
      otherAccount: { id: '2', name: 'Visa' },
      version: 7,
      otherVersion: 8,
    };
    await edit(transfer);

    submit('Pay the card');
    const save = http.expectOne({ method: 'PUT', url: '/api/transactions/a' });
    expect(save.request.body).toMatchObject({
      accountId: '1',
      otherAccountId: '2',
      amount: -350,
      version: 7,
      otherVersion: 8,
    });
    save.flush(null, { status: 204, statusText: 'No Content' });

    await vi.waitFor(() => expect(dialog()).toBeNull());
    await answerDetails(transfer);
  });

  it("shows a corrected starting balance and leads to the Account's page after deleting it", async () => {
    const {
      router,
      http,
      page,
      submit,
      dialog,
      settle,
      answerDetails,
      answerList,
    } = await openForm();
    const opening = { ...coffee, type: 'opening', amount: 10000, title: null };
    const press = (name: string, within: ParentNode) =>
      [...within.querySelectorAll('button')]
        .find(({ textContent }) => textContent?.trim() === name)
        ?.click();
    await router.navigateByUrl('/transactions/a');
    await answerDetails(opening);

    press('Correct starting balance', page());
    await settle();
    submit('');
    http
      .expectOne({ method: 'PUT', url: '/api/accounts/1/starting-balance' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(dialog()).toBeNull());
    await answerDetails({ ...opening, amount: 20000, version: 2 });
    expect(page().querySelector('dl')?.textContent).toContain('200.00');

    press('Delete starting balance', page());
    await settle();
    press('Delete', document.querySelector('[role=dialog]') as HTMLElement);
    await vi.waitFor(() =>
      http
        .expectOne({
          method: 'DELETE',
          url: '/api/accounts/1/starting-balance?version=2',
        })
        .flush(null, { status: 204, statusText: 'No Content' }),
    );
    await vi.waitFor(() => expect(router.url).toBe('/accounts/1'));
    await answerList(wallet, 0);
  });

  it('closes the dialog without asking when the User goes back', async () => {
    const { router, dialog, edit } = await openForm();
    await edit(coffee);
    expect(dialog()).not.toBeNull();

    await router.navigateByUrl('/');

    expect(dialog()).toBeNull();
  });
});
