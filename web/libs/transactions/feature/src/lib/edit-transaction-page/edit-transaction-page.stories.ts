import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  getGetTransactionMockHandler,
  getGetTransactionMockHandler404,
  getListAccountsMockHandler,
  getListPayeesMockHandler,
} from '@kontorfish/transactions/api-client/mocks';
import {
  AccountPageStore,
  OpenedTransaction,
  TransactionEditError,
  TransactionsError,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { EditTransactionPage } from './edit-transaction-page';

const coffee: OpenedTransaction = {
  id: 'a',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -350,
  date: '2026-12-01',
  title: 'Coffee',
  payee: { id: 'p-corner-shop', name: 'Corner shop' },
  otherAccount: null,
  description: null,
  recurringTransaction: { id: 'x', title: 'Morning coffee' },
  version: 7,
  otherVersion: null,
};

const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for TransactionsStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  return {
    openedStatus: signal(status).asReadonly(),
    opened: signal(status === 'loaded' ? coffee : undefined).asReadonly(),
    openedAccounts: signal(
      status === 'loaded' ? [coffee.account, visa] : [],
    ).asReadonly(),
    payees: signal([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-corner-shop', name: 'Corner shop' },
    ]).asReadonly(),
    errors: signal<TransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openTransaction: fn(),
    edit: fn(async () => false),
    delete: fn(async () => false),
  };
}

const withFakeStore = (store: object) =>
  moduleMetadata({
    providers: [{ provide: TransactionsStore, useValue: store }],
  });

const params = { accountId: '1', transactionId: 'a' };

const meta = preview.meta({
  title: 'Transactions/EditTransactionPage',
  component: EditTransactionPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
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
    await expect(editedStore.openTransaction).toHaveBeenCalledExactlyOnceWith(
      '1',
      'a',
    );

    await userEvent.type(canvas.getByLabelText('Title'), ' to go');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(editedStore.edit).toHaveBeenCalledExactlyOnceWith('a', {
      accountId: '1',
      amount: -350,
      date: '2026-12-01',
      title: 'Coffee to go',
      payeeId: 'p-corner-shop',
      description: '',
      version: 7,
      otherVersion: null,
    });
  },
});

const movedStore = fakeStore('loaded');

export const MoveToAnotherAccount = meta.story({
  decorators: [withFakeStore(movedStore)],
  play: async ({ canvas, userEvent }) => {
    const account = canvas.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Wallet');

    await userEvent.selectOptions(account, 'Visa');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(movedStore.edit).toHaveBeenCalledExactlyOnceWith(
      'a',
      expect.objectContaining({ accountId: '2', title: 'Coffee' }),
    );
  },
});

const turnedStore = fakeStore('loaded');

export const TurnIntoTransfer = meta.story({
  decorators: [withFakeStore(turnedStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(
      within(await canvas.findByRole('listbox')).getByRole('option', {
        name: 'Visa',
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(turnedStore.edit).toHaveBeenCalledExactlyOnceWith('a', {
      accountId: '1',
      amount: -350,
      date: '2026-12-01',
      title: 'Coffee',
      otherAccountId: '2',
      description: '',
      version: 7,
      otherVersion: null,
    });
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
      'a',
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
  },
});

const deletedStore = fakeStore('loaded');

export const Delete = meta.story({
  decorators: [withFakeStore(deletedStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete transaction' }),
    );
    await expect(deletedStore.delete).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(deletedStore.delete).toHaveBeenCalledExactlyOnceWith('a', 7, null),
    );
  },
});

const transfer: OpenedTransaction = {
  ...coffee,
  payee: null,
  otherAccount: { id: '2', name: 'Visa' },
  recurringTransaction: null,
  otherVersion: 8,
};
const transferStore = {
  ...fakeStore('loaded'),
  opened: signal(transfer).asReadonly(),
};

/** Editing and deleting a transfer send the versions of both sides. */
export const EditTransfer = meta.story({
  decorators: [withFakeStore(transferStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(transferStore.edit).toHaveBeenCalledExactlyOnceWith('a', {
      accountId: '1',
      amount: 350,
      date: '2026-12-01',
      title: 'Coffee',
      otherAccountId: '2',
      description: '',
      version: 7,
      otherVersion: 8,
    });
  },
});

const endedStore = {
  ...fakeStore('loaded'),
  opened: signal(transfer).asReadonly(),
  errors: signal<TransactionEditError[]>([
    { reason: 'deletesOtherSide', account: 'Visa' },
  ]).asReadonly(),
};

/** Confirming that the other side is deleted still sends the versions of both. */
export const ReplaceAccountWithPayee = meta.story({
  decorators: [withFakeStore(endedStore)],
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'Bank');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save and delete' }),
    );

    await waitFor(() =>
      expect(endedStore.edit).toHaveBeenLastCalledWith('a', {
        accountId: '1',
        amount: -350,
        date: '2026-12-01',
        title: 'Coffee',
        payeeName: 'Bank',
        description: '',
        acceptOtherSideDeletion: true,
        version: 7,
        otherVersion: 8,
      }),
    );
  },
});

export const DeleteTransfer = meta.story({
  decorators: [withFakeStore(transferStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete transfer' }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(transferStore.delete).toHaveBeenCalledExactlyOnceWith('a', 7, 8),
    );
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.openTransaction.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.openTransaction).toHaveBeenCalledExactlyOnceWith(
      '1',
      'a',
    );
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetTransactionMockHandler(coffee),
      getListAccountsMockHandler({
        accounts: [
          {
            ...coffee.account,
            type: 'cash',
            balance: 0,
            projectedBalance: null,
          },
          {
            id: '3',
            name: 'Yen',
            type: 'cash',
            currency: 'JPY',
            balance: 0,
            projectedBalance: null,
          },
        ],
      }),
      getListPayeesMockHandler({
        payees: [
          { id: 'p-rewe', name: 'Rewe' },
          { id: 'p-corner-shop', name: 'Corner shop' },
        ],
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByLabelText('Title')).toHaveValue('Coffee');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('3.50');
    await expect(
      canvas.getByRole('link', { name: 'Morning coffee' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x\/edit$/),
    );
    // Only Accounts with its currency.
    const account = canvas.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Wallet');
    await expect(account.querySelectorAll('option')).toHaveLength(1);
    await userEvent.click(
      await canvas.findByRole('combobox', { name: 'Payee' }),
    );
    await expect(canvas.getByRole('option', { name: 'Rewe' })).toBeVisible();
  },
});

export const MissingFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(getGetTransactionMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Transaction not found' }),
    ).toBeVisible();
  },
});

/** The address names the Wallet, but the transaction belongs to another Account. */
export const InAnotherAccountFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetTransactionMockHandler({
        ...coffee,
        account: { ...coffee.account, id: '2', name: 'Visa' },
      }),
      getListAccountsMockHandler({ accounts: [] }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Transaction not found' }),
    ).toBeVisible();
  },
});

const sent = fn();

/** The payee was merged since it was picked. Everything entered stays, and saving again adds the payee as a new one. */
export const PayeeIsGoneFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    sent.mockClear();
    let payees = [{ id: 'p-rewe', name: 'Rewe' }, coffee.payee];
    msw.use(
      getGetTransactionMockHandler(coffee),
      getListAccountsMockHandler({ accounts: [] }),
      http.get('*/api/payees', () => HttpResponse.json({ payees })),
      http.put('*/api/transactions/:transactionId', async ({ request }) => {
        sent(await request.json());
        payees = [coffee.payee];
        return HttpResponse.json(
          {
            errors: [
              { pointer: '#/payeeId', code: 'payee.unknown', params: {} },
            ],
          },
          { status: 400 },
        );
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const title = await canvas.findByLabelText('Title');
    await userEvent.type(title, ' to go');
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
    await expect(title).toHaveValue('Coffee to go');
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Rewe');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent).toHaveBeenLastCalledWith(
        expect.objectContaining({ payeeName: 'Rewe', title: 'Coffee to go' }),
      ),
    );
  },
});

/** Without the payees, the field can't tell by itself that the saved payee is gone. */
export const PayeeIsGoneAndPayeesFailFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    sent.mockClear();
    let isRejected = false;
    msw.use(
      getGetTransactionMockHandler(coffee),
      getListAccountsMockHandler({ accounts: [] }),
      http.get('*/api/payees', () =>
        isRejected
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json({ payees: [coffee.payee] }),
      ),
      http.put('*/api/transactions/:transactionId', async ({ request }) => {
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
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save' });
    await userEvent.click(save);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-corner-shop' }),
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This is a new payee.',
    );

    await userEvent.click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'Corner shop' }),
    );
  },
});

const requested = fn();

/** With the keyboard. Neither what was entered nor the focus gets lost, and nothing is sent twice. */
export const ChangedMeanwhile = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, TransactionsStore] }),
  ],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    const reject = async ({ request }: { request: Request }) => {
      requested(request.method);
      // Long enough for the browser to take the focus from a disabled button.
      await delay(100);
      return new HttpResponse(null, { status: 409 });
    };
    msw.use(
      getGetTransactionMockHandler(coffee),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', reject),
      http.delete('*/api/transactions/:transactionId', reject),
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

    const open = canvas.getByRole('button', { name: 'Delete transaction' });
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
