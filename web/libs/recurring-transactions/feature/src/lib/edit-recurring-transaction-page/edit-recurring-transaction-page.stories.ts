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
import { of } from 'rxjs';
import { expect, fireEvent, fn, screen, spyOn, waitFor } from 'storybook/test';
import { EditRecurringTransactionPage } from './edit-recurring-transaction-page';

const rent: OpenedRecurringTransaction = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: 'Landlord',
  description: null,
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  originalDay: 31,
  endDate: null,
};
const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for RecurringTransactionsStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  const isLoaded = status === 'loaded';
  return {
    openedStatus: signal(status).asReadonly(),
    opened: signal(isLoaded ? rent : undefined).asReadonly(),
    openedAccounts: signal(isLoaded ? [visa, rent.account] : []).asReadonly(),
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
      payee: 'Landlord',
      description: '',
      intervalCount: 1,
      intervalUnit: 'months',
      nextDate: '2027-02-15',
      shownNextDate: '2027-01-31',
      shownOriginalDay: 31,
      endDate: null,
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
      '3 transactions from this recurring transaction already exist.',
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
      expect.objectContaining({ title: 'Flat', applyTo: 'all' }),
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
        await canvas.findByRole('button', { name: 'Delete' }),
      );
    };

    await confirmDeletion();
    await waitFor(() =>
      expect(deletedStore.delete).toHaveBeenCalledExactlyOnceWith('r'),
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
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText('Title')).toHaveValue('Rent');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('1,200.00');
    await expect(canvas.getByLabelText('Next date')).toHaveValue('2027-01-31');
  },
});

export const MissingFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [RecurringTransactionsStore] })],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetRecurringTransactionMockHandler404(),
      getListAccountsMockHandler({ accounts: [] }),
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
