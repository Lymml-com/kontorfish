import {
  clickOutside,
  dialogsClosed,
  openDialog,
  pressEscape,
} from '#storybook/dialogs';
import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  DeletionError,
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  getGetTransactionMockHandler,
  getListAccountsMockHandler,
  getListPayeesMockHandler,
} from '@kontorfish/transactions/api-client/mocks';
import {
  AccountPageStore,
  OrdinaryTransaction,
  StartingBalanceStore,
  TransactionEditError,
  TransactionPageStore,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import {
  applicationConfig,
  moduleMetadata,
  StoryContext,
} from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { TransactionPage } from '../transaction-page/transaction-page';

const coffee: OrdinaryTransaction = {
  id: 'a',
  type: 'ordinary',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -350,
  date: '2026-12-01',
  title: 'Coffee',
  payee: { id: 'p-corner-shop', name: 'Corner shop' },
  otherAccount: null,
  otherSide: null,
  description: null,
  recurringTransaction: { id: 'x', title: 'Morning coffee' },
  version: 7,
  otherVersion: null,
};

const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for TransactionsStore, so the dialog renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  return {
    formStatus: signal(status).asReadonly(),
    accountsFor: () => [coffee.account, visa],
    payees: signal([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-corner-shop', name: 'Corner shop' },
    ]).asReadonly(),
    errors: signal<TransactionEditError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openForm: fn(),
    edit: fn(async () => false),
  };
}

/** The dialog opens on the page of this transaction. */
const withFakeStore = (store: object, transaction = coffee) =>
  moduleMetadata({
    providers: [
      { provide: TransactionsStore, useValue: store },
      { provide: StartingBalanceStore, useValue: {} },
      {
        provide: TransactionPageStore,
        useValue: {
          status: signal('loaded').asReadonly(),
          transaction: signal(transaction).asReadonly(),
          deletionError: signal<DeletionError | null>(null).asReadonly(),
          busy: signal(false).asReadonly(),
          load: fn(),
          reload: fn(),
          unload: fn(),
          forgetDeletion: fn(),
        },
      },
    ],
  });

const withRealStore = moduleMetadata({
  providers: [
    AccountPageStore,
    TransactionPageStore,
    TransactionsStore,
    StartingBalanceStore,
  ],
});

const params = { transactionId: 'a' };

const meta = preview.meta({
  title: 'Transactions/EditTransactionDialog',
  component: TransactionPage,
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
  play: async (context) => {
    const { userEvent } = context;
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    await expect(editedStore.openForm).toHaveBeenCalledOnce();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAccessibleDescription('Coffee');
    await expect(dialog).toHaveFocus();

    await userEvent.type(form.getByLabelText('Title'), ' to go');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    const account = form.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Wallet');

    await userEvent.selectOptions(account, 'Visa');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(movedStore.edit).toHaveBeenCalledExactlyOnceWith(
      'a',
      expect.objectContaining({ accountId: '2', title: 'Coffee' }),
    );
  },
});

const turnedStore = fakeStore('loaded');

export const TurnIntoTransfer = meta.story({
  decorators: [withFakeStore(turnedStore)],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    await userEvent.click(form.getByLabelText('Payee'));
    await userEvent.click(
      within(await form.findByRole('listbox')).getByRole('option', {
        name: 'Visa',
      }),
    );
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    await userEvent.click(form.getByLabelText('Payee'));
    await userEvent.click(form.getByRole('option', { name: 'Rewe' }));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(otherPayeeStore.edit).toHaveBeenCalledExactlyOnceWith(
      'a',
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
  },
});

const transfer: OrdinaryTransaction = {
  ...coffee,
  payee: null,
  otherAccount: { id: '2', name: 'Visa' },
  otherSide: { id: 'b', date: '2026-12-01', title: 'Coffee' },
  recurringTransaction: null,
  otherVersion: 8,
};
const transferStore = fakeStore('loaded');

/** Editing a transfer sends the versions of both sides. */
export const EditTransfer = meta.story({
  decorators: [withFakeStore(transferStore, transfer)],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transfer');
    await userEvent.click(form.getByLabelText('Income'));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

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
  errors: signal<TransactionEditError[]>([
    { reason: 'deletesOtherSide', account: 'Visa' },
  ]).asReadonly(),
};

/** Confirming that the other side is deleted still sends the versions of both. */
export const ReplaceAccountWithPayee = meta.story({
  decorators: [withFakeStore(endedStore, transfer)],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transfer');
    const payee = form.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'Bank');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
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

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [withRealStore],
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    await expect(await form.findByLabelText('Title')).toHaveValue('Coffee');
    await expect(form.getByLabelText('Expense')).toBeChecked();
    await expect(form.getByLabelText('Amount')).toHaveValue('3.50');
    await expect(
      form.getByRole('link', { name: 'Morning coffee' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x$/),
    );
    // Only Accounts with its currency.
    const account = form.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Wallet');
    await expect(account.querySelectorAll('option')).toHaveLength(1);
    await userEvent.click(await form.findByRole('combobox', { name: 'Payee' }));
    await expect(form.getByRole('option', { name: 'Rewe' })).toBeVisible();
  },
});

const sent = fn();

/** The payee was merged since it was picked. Everything entered stays, and saving again adds the payee as a new one. */
export const PayeeIsGoneFromApi = meta.story({
  decorators: [withRealStore],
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    const title = await form.findByLabelText('Title');
    await userEvent.type(title, ' to go');
    await userEvent.click(await form.findByRole('combobox', { name: 'Payee' }));
    await userEvent.click(await form.findByRole('option', { name: 'Rewe' }));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(await form.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
    await waitFor(() =>
      expect(form.getByRole('status')).toHaveTextContent(
        'This is a new payee.',
      ),
    );
    await expect(title).toHaveValue('Coffee to go');
    await expect(form.getByLabelText('Payee')).toHaveValue('Rewe');

    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent).toHaveBeenLastCalledWith(
        expect.objectContaining({ payeeName: 'Rewe', title: 'Coffee to go' }),
      ),
    );
  },
});

/** Without the payees, the field can't tell by itself that the saved payee is gone. */
export const PayeeIsGoneAndPayeesFailFromApi = meta.story({
  decorators: [withRealStore],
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, 'Edit transaction');
    const save = await form.findByRole('button', { name: 'Save' });
    await userEvent.click(save);
    await expect(await form.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-corner-shop' }),
    );
    await expect(form.getByRole('status')).toHaveTextContent(
      'This is a new payee.',
    );

    await userEvent.click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'Corner shop' }),
    );
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async (context) => {
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    await expect(form.getByRole('alert')).toHaveTextContent(
      "The form couldn't be loaded.",
    );
    await expect(dialog).toHaveAccessibleDescription('Coffee');
    failedStore.openForm.mockClear();

    await context.userEvent.click(
      form.getByRole('button', { name: 'Try again' }),
    );
    await expect(failedStore.openForm).toHaveBeenCalledOnce();
    await context.userEvent.click(form.getByRole('button', { name: 'Cancel' }));

    await dialogsClosed();
  },
});

const loadedAccounts = getListAccountsMockHandler({ accounts: [] });

/** The Accounts load at the second attempt, and the payees never do. The focus stays in the dialog. */
export const LoadedAtSecondAttemptFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    let attempts = 0;
    msw.use(
      getGetTransactionMockHandler(coffee),
      http.get('*/api/payees', () => new HttpResponse(null, { status: 500 })),
      http.get('*/api/accounts', async () => {
        await delay(100);
        return attempts++ === 0
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json({ accounts: [] });
      }),
    );
  },
  play: async (context) => {
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    await expect(form.getByRole('status')).toHaveTextContent('Loading…');

    await context.userEvent.click(
      await form.findByRole('button', { name: 'Try again' }),
    );

    await expect(await form.findByLabelText('Title')).toHaveValue('Coffee');
    await waitFor(() => expect(dialog).toHaveFocus());
  },
});

const waysToClose = [
  pressEscape,
  clickOutside,
  () => userEvent.click(screen.getByRole('button', { name: 'Cancel' })),
];

const findQuestion = () =>
  screen.findByRole('dialog', { name: 'Discard your changes?' });

/** Answers the question whether to discard the changes. */
const answer = async (name: 'Keep editing' | 'Discard') =>
  userEvent.click(within(await findQuestion()).getByRole('button', { name }));

/** Also if every field is back to what it was. */
export const ClosedWithoutChanges = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    for (const close of waysToClose) {
      const { button, form } = await openDialog(context, 'Edit transaction');
      const title = form.getByLabelText('Title');
      await userEvent.type(title, 's');
      await userEvent.type(title, '{Backspace}');
      await userEvent.click(form.getByLabelText('Income'));
      await userEvent.click(form.getByLabelText('Expense'));
      const payee = form.getByLabelText('Payee');
      await userEvent.click(payee);
      await userEvent.click(form.getByRole('option', { name: 'Rewe' }));
      await userEvent.clear(payee);
      await userEvent.type(payee, 'Corner shop{Escape}');

      await close();

      await dialogsClosed();
      await expect(button).toHaveFocus();
    }
  },
});

/** Each way of closing asks. Keeping the changes is the harmless answer, and Escape gives it, too. */
export const AsksBeforeDiscarding = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    for (const close of waysToClose) {
      const { button, dialog, form } = await openDialog(
        context,
        'Edit transaction',
      );
      const title = form.getByLabelText('Title');
      await expect(title).toHaveValue('Coffee');
      await userEvent.type(title, ' to go');

      for (const keep of [pressEscape, () => answer('Keep editing')]) {
        await close();
        const question = await findQuestion();
        await expect(question).toHaveAccessibleDescription(
          'What you entered in this form will be lost.',
        );
        await waitFor(() =>
          expect(
            within(question).getByRole('button', { name: 'Keep editing' }),
          ).toHaveFocus(),
        );

        await keep();

        await waitFor(() => expect(question).not.toBeInTheDocument());
        await expect(dialog).toBeVisible();
        await expect(title).toHaveValue('Coffee to go');
        await expect(dialog).toContainElement(
          document.activeElement as HTMLElement,
        );
      }

      await close();
      await answer('Discard');

      await dialogsClosed();
      await expect(button).toHaveFocus();
    }
  },
});

type Form = Awaited<ReturnType<typeof openDialog>>['form'];

export const EveryFieldCounts = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    const changes: ((form: Form) => Promise<void>)[] = [
      (form) => userEvent.selectOptions(form.getByLabelText('Account'), 'Visa'),
      (form) => userEvent.click(form.getByLabelText('Income')),
      (form) => userEvent.type(form.getByLabelText('Amount'), '1'),
      (form) => userEvent.clear(form.getByLabelText('Date')),
      (form) => userEvent.clear(form.getByLabelText('Title')),
      (form) => userEvent.clear(form.getByLabelText('Payee')),
      async (form) => {
        await userEvent.click(form.getByLabelText('Payee'));
        await userEvent.click(form.getByRole('option', { name: 'Rewe' }));
      },
      (form) => userEvent.type(form.getByLabelText('Description'), 'Black'),
    ];
    for (const change of changes) {
      const { form } = await openDialog(context, 'Edit transaction');
      await change(form);

      await userEvent.click(form.getByRole('button', { name: 'Cancel' }));

      await answer('Discard');
      await dialogsClosed();
    }
  },
});

/** The text is the same, but saving would end the transfer. */
export const PayeeNamedLikeTheAccountCounts = meta.story({
  decorators: [
    withFakeStore(
      {
        ...fakeStore('loaded'),
        payees: signal([{ id: 'p-visa', name: 'Visa' }]).asReadonly(),
      },
      {
        ...coffee,
        payee: null,
        otherAccount: { id: '2', name: 'Visa' },
        otherSide: { id: 'b', date: '2026-12-01', title: 'Coffee' },
      },
    ),
  ],
  play: async (context) => {
    const { form } = await openDialog(context, 'Edit transfer');
    await userEvent.click(form.getByLabelText('Payee'));
    await userEvent.click(
      within(form.getByRole('group', { name: 'Payees' })).getByRole('option', {
        name: 'Visa',
      }),
    );
    await expect(form.getByLabelText('Payee')).toHaveValue('Visa');

    await userEvent.click(form.getByRole('button', { name: 'Cancel' }));

    await answer('Discard');
    await dialogsClosed();
  },
});

const withRouteForLinks = applicationConfig({
  providers: [provideRouter([{ path: '**', children: [] }])],
});

export const FollowsLinkWithoutChanges = meta.story({
  decorators: [withFakeStore(fakeStore('loaded')), withRouteForLinks],
  play: async (context) => {
    const address = location.href;
    const { form } = await openDialog(context, 'Edit transaction');
    try {
      await userEvent.click(form.getByRole('link', { name: 'Morning coffee' }));

      await dialogsClosed();
      await expect(location.pathname).toMatch(/\/recurring-transactions\/x$/);
    } finally {
      history.replaceState(null, '', address);
    }
  },
});

/** The link leaves the page, so it asks, too. */
export const AsksBeforeFollowingLink = meta.story({
  decorators: [withFakeStore(fakeStore('loaded')), withRouteForLinks],
  play: async (context) => {
    const address = location.href;
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    await userEvent.type(form.getByLabelText('Title'), ' to go');
    const link = form.getByRole('link', { name: 'Morning coffee' });
    try {
      await userEvent.click(link);
      await answer('Keep editing');
      await waitFor(() => expect(link).toHaveFocus());
      await expect(dialog).toBeVisible();
      await expect(location.href).toBe(address);

      await userEvent.click(link);
      await answer('Discard');

      await dialogsClosed();
      await expect(location.pathname).toMatch(/\/recurring-transactions\/x$/);
    } finally {
      history.replaceState(null, '', address);
    }
  },
});

/** Escape closes the suggestions first. */
export const EscapeInPayeeField = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    const { form } = await openDialog(context, 'Edit transaction');
    await context.userEvent.click(form.getByLabelText('Payee'));
    await expect(form.getByRole('listbox')).toBeVisible();

    await pressEscape();
    await waitFor(() => expect(form.queryByRole('listbox')).toBeNull());
    await expect(screen.getByRole('dialog')).toBeVisible();

    await pressEscape();
    await dialogsClosed();
  },
});

const savingStore = {
  ...fakeStore('loaded'),
  saving: signal(true).asReadonly(),
};

export const StaysOpenWhileSaving = meta.story({
  decorators: [withFakeStore(savingStore)],
  play: async (context) => {
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    const cancel = form.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toHaveAttribute('aria-disabled', 'true');

    await context.userEvent.type(form.getByLabelText('Title'), ' to go');
    await context.userEvent.click(cancel);
    await context.userEvent.click(form.getByRole('link'));
    await pressEscape();
    await clickOutside();

    await expect(screen.getAllByRole('dialog')).toEqual([dialog]);
    await expect(dialog).toBeVisible();
  },
});

/** The browser's Back button closes it without asking, even while saving. */
export const ClosedByNavigation = meta.story({
  decorators: [withFakeStore(savingStore)],
  play: async (context) => {
    const { form } = await openDialog(context, 'Edit transaction');
    await userEvent.type(form.getByLabelText('Title'), ' to go');
    const address = location.href;
    history.pushState(null, '', '#elsewhere');
    window.dispatchEvent(new PopStateEvent('popstate'));
    try {
      await dialogsClosed();
    } finally {
      history.replaceState(null, '', address);
    }
  },
});

/** "Go back" returns to the form as it was filled in, and Escape closes only the question. */
export const QuestionOnTopFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    sent.mockClear();
    msw.use(
      getGetTransactionMockHandler(coffee),
      loadedAccounts,
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', async ({ request }) => {
        const body = (await request.json()) as { acceptBeforeStart?: boolean };
        sent(body);
        return body.acceptBeforeStart
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json(
              {
                errors: [
                  {
                    pointer: '#/date',
                    code: 'date.beforeStart',
                    params: { start: '2026-12-05' },
                  },
                ],
              },
              { status: 400 },
            );
      }),
    );
  },
  play: async (context) => {
    const { userEvent } = context;
    const { button, dialog, form } = await openDialog(
      context,
      'Edit transaction',
    );
    const title = await form.findByLabelText('Title');
    await userEvent.type(title, ' to go');
    const save = form.getByRole('button', { name: 'Save' });
    const name = 'Save it before the Account starts?';

    for (const goBack of [
      pressEscape,
      () => userEvent.click(screen.getByRole('button', { name: 'Go back' })),
    ]) {
      await userEvent.click(save);
      const question = await screen.findByRole('dialog', { name });
      await expect(question).toHaveAccessibleDescription(
        /^This Account starts/,
      );
      await expect(dialog).toHaveAccessibleName('Edit transaction');
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Go back' })).toHaveFocus(),
      );

      await goBack();

      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name })).toBeNull(),
      );
      await expect(dialog).toBeVisible();
      await expect(title).toHaveValue('Coffee to go');
      await expect(save).toHaveFocus();
    }

    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save anyway' }),
    );
    await dialogsClosed();
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Coffee to go',
        acceptBeforeStart: true,
      }),
    );
    await expect(button).toHaveFocus();
  },
});

/** It becomes a transfer in another Account. The button keeps the focus while the new state loads. */
export const SavedFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    let current = coffee;
    msw.use(
      http.get('*/api/transactions/:transactionId', async () => {
        await delay(50);
        return HttpResponse.json(current);
      }),
      loadedAccounts,
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', () => {
        current = {
          ...coffee,
          account: visa,
          payee: null,
          otherAccount: { id: '4', name: 'Savings' },
          otherSide: { id: 'b', date: '2026-12-01', title: 'From Visa' },
          version: 8,
          otherVersion: 9,
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async (context) => {
    const { button, form } = await openDialog(context, 'Edit transaction');
    await context.userEvent.click(
      await form.findByRole('button', { name: 'Save' }),
    );

    await dialogsClosed();
    await expect(
      await context.canvas.findByRole('link', { name: 'Savings' }),
    ).toBeVisible();
    await expect(
      context.canvas.getByRole('link', { name: 'Visa' }),
    ).toBeVisible();
    await expect(button).toHaveTextContent('Edit transfer');
    await expect(button).toHaveFocus();
  },
});

/** Someone else has saved it as "Tea" since the page was opened. */
const changedMeanwhile = (answer: () => Response) => ({
  decorators: [withRealStore],
  beforeEach: ({ msw }: Pick<StoryContext, 'msw'>) => {
    sent.mockClear();
    let current = coffee;
    msw.use(
      http.get('*/api/transactions/:transactionId', () =>
        HttpResponse.json(current),
      ),
      loadedAccounts,
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', async ({ request }) => {
        sent(await request.json());
        current = { ...coffee, title: 'Tea', version: 8 };
        // Long enough for the browser to take the focus from a disabled button.
        await delay(100);
        return answer();
      }),
    );
  },
});

/** With the keyboard. Neither what was entered nor the focus gets lost, and nothing is sent twice. */
export const ChangedMeanwhileFromApi = meta.story({
  ...changedMeanwhile(() => new HttpResponse(null, { status: 409 })),
  play: async (context) => {
    const { button, form } = await openDialog(context, 'Edit transaction');
    await context.userEvent.type(await form.findByLabelText('Title'), ' to go');
    const save = form.getByRole('button', { name: 'Save' });
    save.focus();
    await context.userEvent.keyboard('{Enter}{Enter}');

    await expect(await form.findByRole('alert')).toHaveTextContent(
      'changed in the meantime, so nothing was saved',
    );
    await expect(save).toHaveFocus();
    await expect(sent).toHaveBeenCalledOnce();
    await expect(form.getByLabelText('Title')).toHaveValue('Coffee to go');

    await context.userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    await answer('Discard');
    await dialogsClosed();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Tea' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

/** Saving again still sends the version that the form was opened with. */
export const MaybeSavedFromApi = meta.story({
  ...changedMeanwhile(() => HttpResponse.error()),
  play: async (context) => {
    const { button, form } = await openDialog(context, 'Edit transaction');
    const save = await form.findByRole('button', { name: 'Save' });
    await context.userEvent.click(save);
    await expect(await form.findByRole('alert')).toHaveTextContent(
      'your changes may have been saved or not. Cancel to see the current state.',
    );

    await context.userEvent.click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ version: 7 }),
    );

    await expect(await form.findByRole('alert')).toBeVisible();
    await context.userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    await dialogsClosed();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Tea' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

/** What is wrong is said in the dialog, which stays open with what was entered. */
export const InvalidInputFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetTransactionMockHandler(coffee),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', () =>
        HttpResponse.json(
          {
            errors: [
              { pointer: '#/amount', code: 'amount.missing', params: {} },
            ],
          },
          { status: 400 },
        ),
      ),
    );
  },
  play: async (context) => {
    const { userEvent } = context;
    const { dialog, form } = await openDialog(context, 'Edit transaction');
    const title = await form.findByLabelText('Title');
    await userEvent.type(title, ' to go');
    await userEvent.clear(form.getByLabelText('Amount'));
    const save = form.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    await expect(await form.findByRole('alert')).toHaveTextContent(
      'Enter an amount.',
    );
    await expect(dialog).toBeVisible();
    await expect(title).toHaveValue('Coffee to go');
    await expect(save).toHaveFocus();
  },
});

/** The page is still loading again after the attempt without an answer. It stays, and the button gets the focus back. */
export const SavedWhilePageReloadsFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    let current = coffee;
    let attempts = 0;
    msw.use(
      http.get('*/api/transactions/:transactionId', async () => {
        const answer = current;
        if (attempts > 0) await delay(400);
        return HttpResponse.json(answer);
      }),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/transactions/:transactionId', () => {
        if (attempts++ === 0) return HttpResponse.error();
        current = { ...coffee, title: 'Tea', version: 8 };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async (context) => {
    const { button, form } = await openDialog(context, 'Edit transaction');
    const save = await form.findByRole('button', { name: 'Save' });
    await context.userEvent.click(save);
    await form.findByRole('alert');
    await context.userEvent.click(save);

    await dialogsClosed();
    await expect(button).toBeVisible();
    await expect(button).toHaveFocus();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Tea' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});
