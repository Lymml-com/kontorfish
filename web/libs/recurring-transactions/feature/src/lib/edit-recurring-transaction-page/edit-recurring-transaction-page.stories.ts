import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  getGetRecurringTransactionMockHandler,
  getGetRecurringTransactionMockHandler404,
  getListAccountsMockHandler,
  getListPayeesMockHandler,
} from '@kontorfish/recurring-transactions/api-client/mocks';
import {
  ApplyToNeeded,
  OpenedRecurringTransaction,
  RecurringTransactionsError,
  RecurringTransactionsStore,
} from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import {
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fireEvent, fn, screen, spyOn, waitFor } from 'storybook/test';
import { EditRecurringTransactionPage } from './edit-recurring-transaction-page';

const rent: OpenedRecurringTransaction = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: { id: 'p-landlord', name: 'Landlord' },
  otherAccount: null,
  description: null,
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  endDate: null,
  version: 7,
};
const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for RecurringTransactionsStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus, opened = rent) {
  const isLoaded = status === 'loaded';
  return {
    openedStatus: signal(status).asReadonly(),
    opened: signal(isLoaded ? opened : undefined).asReadonly(),
    openedAccounts: signal(isLoaded ? [visa, rent.account] : []).asReadonly(),
    payees: signal<{ id: string; name: string }[] | null>([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ]).asReadonly(),
    errors: signal<RecurringTransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openRecurringTransaction: fn(),
    edit: fn(async (): Promise<boolean | ApplyToNeeded> => false),
    delete: fn(async () => false),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: RecurringTransactionsStore, useValue: store }],
  });

const params = { recurringTransactionId: 'r' };

const meta = preview.meta({
  title: 'RecurringTransactions/EditRecurringTransactionPage',
  component: EditRecurringTransactionPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
        provideApi(),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(params)),
            snapshot: { params },
          },
        },
      ],
    }),
  ],
});

const editedStore = fakeStore('loaded');

export const Edit = meta.story({
  decorators: [withFakeStore(editedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(
      editedStore.openRecurringTransaction,
    ).toHaveBeenCalledExactlyOnceWith('r');
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');

    const nextDate = canvas.getByLabelText('Next date');
    await userEvent.clear(nextDate);
    await userEvent.type(nextDate, '2027-02-15');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(editedStore.edit).toHaveBeenCalledExactlyOnceWith('r', {
      accountId: '1',
      amount: -120000,
      title: 'Rent',
      payeeId: 'p-landlord',
      description: '',
      intervalCount: 1,
      intervalUnit: 'months',
      nextDate: '2027-02-15',
      endDate: null,
      version: 7,
    });
  },
});

/** The CDK reads the `keyCode`, which `userEvent` leaves at 0 for this key. */
const pressEscape = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
    keyCode: 27,
  });

const askingStore = fakeStore('loaded');

/** It has created transactions, so the User has to choose which ones the new title applies to. */
export const AsksWhichTransactions = meta.story({
  decorators: [withFakeStore(askingStore)],
  play: async ({ canvas, userEvent }) => {
    askingStore.edit.mockReset();
    askingStore.edit.mockResolvedValue(false);
    askingStore.edit.mockResolvedValueOnce({ transactionCount: 3 });
    askingStore.edit.mockResolvedValueOnce({ transactionCount: 3 });
    const title = canvas.getByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Flat');
    const save = canvas.getByRole('button', { name: 'Save' });

    await userEvent.click(save);
    await expect(await screen.findByRole('dialog')).toHaveTextContent(
      '3 transactions that already exist can change, too.',
    );
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(askingStore.edit).toHaveBeenCalledOnce();
    await expect(title).toHaveValue('Flat');
    await expect(save).toHaveFocus();

    await userEvent.click(save);
    await userEvent.click(await screen.findByRole('button', { name: 'All' }));
    await waitFor(() => expect(askingStore.edit).toHaveBeenCalledTimes(3));
    await expect(askingStore.edit).toHaveBeenLastCalledWith(
      'r',
      expect.objectContaining({ title: 'Flat', applyTo: 'all', version: 7 }),
    );
  },
});

const futureOnly = 'your change to “Payee” applies only to future transactions';

const toAccountStore = fakeStore('loaded');
const fromAccountStore = fakeStore('loaded', {
  ...rent,
  payee: null,
  otherAccount: { id: '2', name: 'Visa' },
});

/** The question says so if the other side changes from or to an Account, too, and keeps what was entered. */
export const AsksWithNewAccount = meta.story({
  decorators: [withFakeStore(toAccountStore)],
  play: async ({ canvas, userEvent }) => {
    toAccountStore.edit.mockReset();
    toAccountStore.edit.mockResolvedValue(false);
    toAccountStore.edit.mockResolvedValueOnce({ transactionCount: 3 });
    const payee = canvas.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'visa');
    await userEvent.type(canvas.getByLabelText('Title'), ' plan');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(await screen.findByRole('dialog')).toHaveTextContent(
      futureOnly,
    );
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(toAccountStore.edit).toHaveBeenCalledTimes(2));
    await expect(toAccountStore.edit).toHaveBeenLastCalledWith(
      'r',
      expect.objectContaining({
        title: 'Rent plan',
        otherAccountId: '2',
        applyTo: 'all',
      }),
    );
  },
});

export const AsksWithRemovedAccount = meta.story({
  decorators: [withFakeStore(fromAccountStore)],
  play: async ({ canvas, userEvent }) => {
    fromAccountStore.edit.mockReset();
    fromAccountStore.edit.mockResolvedValue({ transactionCount: 3 });
    const save = canvas.getByRole('button', { name: 'Save' });

    // It keeps its Account.
    await userEvent.type(canvas.getByLabelText('Title'), ' plan');
    await userEvent.click(save);
    await expect(await screen.findByRole('dialog')).not.toHaveTextContent(
      futureOnly,
    );
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.clear(canvas.getByLabelText('Payee'));
    await userEvent.click(save);
    await expect(await screen.findByRole('dialog')).toHaveTextContent(
      futureOnly,
    );
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  },
});

const otherPayeeStore = fakeStore('loaded');

export const PickAnotherPayee = meta.story({
  decorators: [withFakeStore(otherPayeeStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(canvas.getByRole('option', { name: 'Rewe' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(otherPayeeStore.edit).toHaveBeenCalledExactlyOnceWith(
      'r',
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
  },
});

const deletedStore = fakeStore('loaded');

/** It stays on the form if that fails, and goes to the list once it has worked. */
export const Delete = meta.story({
  decorators: [withFakeStore(deletedStore)],
  play: async ({ canvas, userEvent }) => {
    const navigate = spyOn(Router.prototype, 'navigateByUrl').mockResolvedValue(
      true,
    );
    const confirmDeletion = async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: 'Delete recurring transaction' }),
      );
      await userEvent.click(
        await screen.findByRole('button', { name: 'Delete' }),
      );
    };

    await confirmDeletion();
    await waitFor(() =>
      expect(deletedStore.delete).toHaveBeenCalledExactlyOnceWith('r', 7),
    );
    await expect(navigate).not.toHaveBeenCalled();

    deletedStore.delete.mockResolvedValueOnce(true);
    await confirmDeletion();
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        '/recurring-transactions',
      ),
    );
    await expect(deletedStore.edit).not.toHaveBeenCalled();
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.openRecurringTransaction.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      failedStore.openRecurringTransaction,
    ).toHaveBeenCalledExactlyOnceWith('r');
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetRecurringTransactionMockHandler(rent),
      getListAccountsMockHandler({
        accounts: [
          { ...rent.account, type: 'cash', balance: 0, projectedBalance: null },
        ],
      }),
      getListPayeesMockHandler({
        payees: [
          { id: 'p-rewe', name: 'Rewe' },
          { id: 'p-landlord', name: 'Landlord' },
        ],
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByLabelText('Title')).toHaveValue('Rent');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('1,200.00');
    await expect(canvas.getByLabelText('Next date')).toHaveValue('2027-01-31');
    const payee = await canvas.findByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveValue('Landlord');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This payee already exists.',
    );
    await userEvent.click(payee);
    await expect(canvas.getByRole('option', { name: 'Rewe' })).toBeVisible();
  },
});

export const MissingFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetRecurringTransactionMockHandler404(),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', {
        name: 'Recurring transaction not found',
      }),
    ).toBeVisible();
  },
});

const sent = fn();

/** The payee was merged since it was picked. Everything entered stays, and saving again adds the payee as a new one. */
export const PayeeIsGoneFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    sent.mockClear();
    let payees = [{ id: 'p-rewe', name: 'Rewe' }, rent.payee];
    msw.use(
      getGetRecurringTransactionMockHandler(rent),
      getListAccountsMockHandler({ accounts: [] }),
      http.get('*/api/payees', () => HttpResponse.json({ payees })),
      http.put(
        '*/api/recurring-transactions/:recurringTransactionId',
        async ({ request }) => {
          sent(await request.json());
          payees = [rent.payee];
          return HttpResponse.json(
            {
              errors: [
                { pointer: '#/payeeId', code: 'payee.unknown', params: {} },
              ],
            },
            { status: 400 },
          );
        },
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const title = await canvas.findByLabelText('Title');
    await userEvent.type(title, ' plan');
    await userEvent.click(
      await canvas.findByRole('combobox', { name: 'Payee' }),
    );
    await userEvent.click(await canvas.findByRole('option', { name: 'Rewe' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(
        'This is a new payee.',
      ),
    );
    await expect(title).toHaveValue('Rent plan');
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Rewe');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent).toHaveBeenLastCalledWith(
        expect.objectContaining({ payeeName: 'Rewe', title: 'Rent plan' }),
      ),
    );
  },
});

/** Without the payees, the field can't tell by itself that the saved payee is gone. */
export const PayeeIsGoneAndPayeesFailFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    sent.mockClear();
    let isRejected = false;
    msw.use(
      getGetRecurringTransactionMockHandler(rent),
      getListAccountsMockHandler({ accounts: [] }),
      http.get('*/api/payees', () =>
        isRejected
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json({ payees: [rent.payee] }),
      ),
      http.put(
        '*/api/recurring-transactions/:recurringTransactionId',
        async ({ request }) => {
          sent(await request.json());
          isRejected = true;
          return HttpResponse.json(
            {
              errors: [
                { pointer: '#/payeeId', code: 'payee.unknown', params: {} },
              ],
            },
            { status: 400 },
          );
        },
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save' });
    await userEvent.click(save);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-landlord' }),
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This is a new payee.',
    );

    await userEvent.click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'Landlord' }),
    );
  },
});

const requested = fn();

/** With the keyboard. Neither what was entered nor the focus gets lost, and nothing is sent twice. */
export const ChangedMeanwhile = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    const reject = async ({ request }: { request: Request }) => {
      requested(request.method);
      // Long enough for the browser to take the focus from a disabled button.
      await delay(100);
      return new HttpResponse(null, { status: 409 });
    };
    msw.use(
      getGetRecurringTransactionMockHandler(rent),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/recurring-transactions/:recurringTransactionId', reject),
      http.delete(
        '*/api/recurring-transactions/:recurringTransactionId',
        reject,
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save' });
    save.focus();
    await userEvent.keyboard('{Enter}{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'changed in the meantime',
    );
    await expect(save).toHaveFocus();
    await expect(requested).toHaveBeenCalledExactlyOnceWith('PUT');

    const open = canvas.getByRole('button', {
      name: 'Delete recurring transaction',
    });
    open.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(requested).toHaveBeenLastCalledWith('DELETE'));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'changed in the meantime',
    );
    await expect(open).toHaveFocus();
    await expect(requested).toHaveBeenCalledTimes(2);
  },
});
