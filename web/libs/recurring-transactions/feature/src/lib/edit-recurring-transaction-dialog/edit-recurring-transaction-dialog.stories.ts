import { dialogsClosed, openDialog, pressEscape } from '#storybook/dialogs';
import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetRecurringTransactionMockHandler,
  getListAccountsMockHandler,
  getListPayeesMockHandler,
} from '@kontorfish/recurring-transactions/api-client/mocks';
import {
  ApplyToNeeded,
  RecurringTransactionListStore,
  RecurringTransactionPageStore,
  RecurringTransactionsError,
  RecurringTransactionsStore,
  ShownRecurringTransaction,
} from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import {
  DeletionError,
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  applicationConfig,
  moduleMetadata,
  StoryContext,
} from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { RecurringTransactionPage } from '../recurring-transaction-page/recurring-transaction-page';

const rent: ShownRecurringTransaction = {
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

/** Stands in for RecurringTransactionsStore, so the dialog renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  return {
    formStatus: signal(status).asReadonly(),
    accountsFor: () => [visa, rent.account],
    payees: signal([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ]).asReadonly(),
    errors: signal<RecurringTransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openForm: fn(),
    edit: fn(async (): Promise<boolean | ApplyToNeeded> => false),
  };
}

/** The dialog opens on the page of this recurring transaction. */
const withFakeStore = (store: object, recurringTransaction = rent) =>
  moduleMetadata({
    providers: [
      { provide: RecurringTransactionsStore, useValue: store },
      {
        provide: RecurringTransactionPageStore,
        useValue: {
          status: signal('loaded').asReadonly(),
          recurringTransaction: signal(recurringTransaction).asReadonly(),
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
    RecurringTransactionListStore,
    RecurringTransactionPageStore,
    RecurringTransactionsStore,
  ],
});

const name = 'Edit recurring transaction';

const discard = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Discard' }));

const applyToQuestion = { name: 'Which transactions should change?' };
const findApplyTo = () => screen.findByRole('dialog', applyToQuestion);
const applyToClosed = () =>
  waitFor(() =>
    expect(screen.queryByRole('dialog', applyToQuestion)).toBeNull(),
  );

const params = { recurringTransactionId: 'r' };

const meta = preview.meta({
  title: 'RecurringTransactions/EditRecurringTransactionDialog',
  component: RecurringTransactionPage,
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
  play: async (context) => {
    const { userEvent } = context;
    const { dialog, form } = await openDialog(context, name);
    await expect(editedStore.openForm).toHaveBeenCalledOnce();
    await expect(dialog).toHaveAccessibleDescription('Rent');
    await expect(dialog).toHaveFocus();
    await expect(form.getByLabelText('Account')).toHaveDisplayValue('Wallet');

    const nextDate = form.getByLabelText('Next date');
    await userEvent.clear(nextDate);
    await userEvent.type(nextDate, '2027-02-15');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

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

const askingStore = fakeStore('loaded');

/**
 * It has created transactions, so the User has to choose on top of the form which ones the new title applies to. Closing
 * the question saves nothing and returns to the form as it was filled in.
 */
export const AsksWhichTransactions = meta.story({
  decorators: [withFakeStore(askingStore)],
  play: async (context) => {
    askingStore.edit.mockReset();
    askingStore.edit.mockResolvedValue({ transactionCount: 3 });
    const { userEvent } = context;
    const { button, dialog, form } = await openDialog(context, name);
    const title = form.getByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Flat');
    const save = form.getByRole('button', { name: 'Save' });

    for (const [index, close] of [
      pressEscape,
      async () =>
        userEvent.click(
          within(await findApplyTo()).getByRole('button', { name: 'Cancel' }),
        ),
    ].entries()) {
      await userEvent.click(save);
      await expect(await findApplyTo()).toHaveAccessibleDescription(
        /^3 transactions that already exist can change, too\./,
      );
      await expect(dialog).toHaveAccessibleName(name);

      await close();

      await applyToClosed();
      await expect(askingStore.edit).toHaveBeenCalledTimes(index + 1);
      await expect(dialog).toBeVisible();
      await expect(title).toHaveValue('Flat');
      await expect(save).toHaveFocus();
    }

    await userEvent.click(save);
    askingStore.edit.mockResolvedValue(true);
    await userEvent.click(await screen.findByRole('button', { name: 'All' }));
    await dialogsClosed();
    await expect(askingStore.edit).toHaveBeenCalledTimes(4);
    await expect(askingStore.edit).toHaveBeenLastCalledWith(
      'r',
      expect.objectContaining({ title: 'Flat', applyTo: 'all', version: 7 }),
    );
    await expect(button).toHaveFocus();
  },
});

const futureOnly = 'your change to “Payee” applies only to future transactions';

const toAccountStore = fakeStore('loaded');
const fromAccountStore = fakeStore('loaded');

/** The question says so if the other side changes from or to an Account, too, and keeps what was entered. */
export const AsksWithNewAccount = meta.story({
  decorators: [withFakeStore(toAccountStore)],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    toAccountStore.edit.mockReset();
    toAccountStore.edit.mockResolvedValue(false);
    toAccountStore.edit.mockResolvedValueOnce({ transactionCount: 3 });
    const payee = form.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'visa');
    await userEvent.type(form.getByLabelText('Title'), ' plan');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(await findApplyTo()).toHaveTextContent(futureOnly);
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
  decorators: [
    withFakeStore(fromAccountStore, {
      ...rent,
      payee: null,
      otherAccount: { id: '2', name: 'Visa' },
    }),
  ],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    fromAccountStore.edit.mockReset();
    fromAccountStore.edit.mockResolvedValue({ transactionCount: 3 });
    const save = form.getByRole('button', { name: 'Save' });

    // It keeps its Account.
    await userEvent.type(form.getByLabelText('Title'), ' plan');
    await userEvent.click(save);
    await expect(await findApplyTo()).not.toHaveTextContent(futureOnly);
    await pressEscape();
    await applyToClosed();

    await userEvent.clear(form.getByLabelText('Payee'));
    await userEvent.click(save);
    await expect(await findApplyTo()).toHaveTextContent(futureOnly);
    await pressEscape();
    await applyToClosed();
  },
});

const otherPayeeStore = fakeStore('loaded');

export const PickAnotherPayee = meta.story({
  decorators: [withFakeStore(otherPayeeStore)],
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    await userEvent.click(form.getByLabelText('Payee'));
    await userEvent.click(form.getByRole('option', { name: 'Rewe' }));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(otherPayeeStore.edit).toHaveBeenCalledExactlyOnceWith(
      'r',
      expect.objectContaining({ payeeId: 'p-rewe' }),
    );
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async (context) => {
    const { form } = await openDialog(context, name);
    await expect(form.getByRole('alert')).toHaveTextContent(
      "The form couldn't be loaded.",
    );
    failedStore.openForm.mockClear();

    await context.userEvent.click(
      form.getByRole('button', { name: 'Try again' }),
    );
    await expect(failedStore.openForm).toHaveBeenCalledOnce();
    await context.userEvent.click(form.getByRole('button', { name: 'Cancel' }));

    await dialogsClosed();
  },
});

export const ClosedWithoutChanges = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    for (const close of [
      pressEscape,
      () => userEvent.click(screen.getByRole('button', { name: 'Cancel' })),
    ]) {
      const { button } = await openDialog(context, name);

      await close();

      await dialogsClosed();
      await expect(button).toHaveFocus();
    }
  },
});

type Form = Awaited<ReturnType<typeof openDialog>>['form'];

/** Closing asks after a change in any of them. */
export const EveryFieldCounts = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async (context) => {
    const changes: ((form: Form) => Promise<void>)[] = [
      (form) => userEvent.selectOptions(form.getByLabelText('Account'), 'Visa'),
      (form) => userEvent.click(form.getByLabelText('Income')),
      (form) => userEvent.type(form.getByLabelText('Amount'), '1'),
      (form) => userEvent.clear(form.getByLabelText('Title')),
      (form) => userEvent.clear(form.getByLabelText('Payee')),
      (form) => userEvent.type(form.getByLabelText('Description'), 'Flat'),
      (form) => userEvent.type(form.getByLabelText('Every'), '2'),
      (form) =>
        userEvent.selectOptions(
          form.getByLabelText('Weeks, months or years'),
          'weeks',
        ),
      (form) => userEvent.clear(form.getByLabelText('Next date')),
      (form) => userEvent.type(form.getByLabelText('End date'), '2027-12-31'),
    ];
    for (const change of changes) {
      const { form } = await openDialog(context, name);
      await change(form);

      await userEvent.click(form.getByRole('button', { name: 'Cancel' }));

      await discard();
      await dialogsClosed();
    }
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [withRealStore],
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    await expect(await form.findByLabelText('Title')).toHaveValue('Rent');
    await expect(form.getByLabelText('Expense')).toBeChecked();
    await expect(form.getByLabelText('Amount')).toHaveValue('1,200.00');
    await expect(form.getByLabelText('Next date')).toHaveValue('2027-01-31');
    const payee = await form.findByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveValue('Landlord');
    await expect(form.getByRole('status')).toHaveTextContent(
      'This payee already exists.',
    );
    await userEvent.click(payee);
    await expect(form.getByRole('option', { name: 'Rewe' })).toBeVisible();
  },
});

const sent = fn();

/** The payee was merged since it was picked. Everything entered stays, and saving again adds the payee as a new one. */
export const PayeeIsGoneFromApi = meta.story({
  decorators: [withRealStore],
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    const title = await form.findByLabelText('Title');
    await userEvent.type(title, ' plan');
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
    await expect(title).toHaveValue('Rent plan');
    await expect(form.getByLabelText('Payee')).toHaveValue('Rewe');

    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent).toHaveBeenLastCalledWith(
        expect.objectContaining({ payeeName: 'Rewe', title: 'Rent plan' }),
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
  play: async (context) => {
    const { userEvent } = context;
    const { form } = await openDialog(context, name);
    const save = await form.findByRole('button', { name: 'Save' });
    await userEvent.click(save);
    await expect(await form.findByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more.",
    );
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeId: 'p-landlord' }),
    );
    await expect(form.getByRole('status')).toHaveTextContent(
      'This is a new payee.',
    );

    await userEvent.click(save);
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'Landlord' }),
    );
  },
});

/** The button keeps the focus while the new state loads. */
export const SavedFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    let current = rent;
    msw.use(
      http.get(
        '*/api/recurring-transactions/:recurringTransactionId',
        async () => {
          await delay(50);
          return HttpResponse.json(current);
        },
      ),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/recurring-transactions/:recurringTransactionId', () => {
        current = { ...rent, title: 'Flat', intervalCount: 2, version: 8 };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async (context) => {
    const { button, form } = await openDialog(context, name);
    await context.userEvent.click(
      await form.findByRole('button', { name: 'Save' }),
    );

    await dialogsClosed();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Flat' }),
    ).toBeVisible();
    await expect(context.canvas.getByText('Every 2 months')).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

/** Someone else has saved it as "Flat" since the page was opened. */
const changedMeanwhile = (answer: () => Response) => ({
  decorators: [withRealStore],
  beforeEach: ({ msw }: Pick<StoryContext, 'msw'>) => {
    sent.mockClear();
    let current = rent;
    msw.use(
      http.get('*/api/recurring-transactions/:recurringTransactionId', () =>
        HttpResponse.json(current),
      ),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put(
        '*/api/recurring-transactions/:recurringTransactionId',
        async ({ request }) => {
          sent(await request.json());
          current = { ...rent, title: 'Flat', version: 8 };
          // Long enough for the browser to take the focus from a disabled button.
          await delay(100);
          return answer();
        },
      ),
    );
  },
});

/** With the keyboard. Neither what was entered nor the focus gets lost, and nothing is sent twice. */
export const ChangedMeanwhileFromApi = meta.story({
  ...changedMeanwhile(() => new HttpResponse(null, { status: 409 })),
  play: async (context) => {
    const { button, form } = await openDialog(context, name);
    await context.userEvent.type(await form.findByLabelText('Title'), ' plan');
    const save = form.getByRole('button', { name: 'Save' });
    save.focus();
    await context.userEvent.keyboard('{Enter}{Enter}');

    await expect(await form.findByRole('alert')).toHaveTextContent(
      'for example because it was due, so nothing was saved',
    );
    await expect(save).toHaveFocus();
    await expect(sent).toHaveBeenCalledOnce();
    await expect(form.getByLabelText('Title')).toHaveValue('Rent plan');

    await context.userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    await discard();
    await dialogsClosed();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Flat' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

/** Saving again still sends the version that the form was opened with. */
export const MaybeSavedFromApi = meta.story({
  ...changedMeanwhile(() => HttpResponse.error()),
  play: async (context) => {
    const { button, form } = await openDialog(context, name);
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
      await context.canvas.findByRole('heading', { name: 'Flat' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

/** What is wrong is said in the dialog, which stays open with what was entered. */
export const InvalidInputFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetRecurringTransactionMockHandler(rent),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/recurring-transactions/:recurringTransactionId', () =>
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
    const { dialog, form } = await openDialog(context, name);
    const title = await form.findByLabelText('Title');
    await userEvent.type(title, ' plan');
    await userEvent.clear(form.getByLabelText('Amount'));
    const save = form.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    await expect(await form.findByRole('alert')).toHaveTextContent(
      'Enter an amount.',
    );
    await expect(dialog).toBeVisible();
    await expect(title).toHaveValue('Rent plan');
    await expect(save).toHaveFocus();
  },
});

/** The page is still loading again after the attempt without an answer. It stays, and the button gets the focus back. */
export const SavedWhilePageReloadsFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    let current = rent;
    let attempts = 0;
    msw.use(
      http.get(
        '*/api/recurring-transactions/:recurringTransactionId',
        async () => {
          const answer = current;
          if (attempts > 0) await delay(400);
          return HttpResponse.json(answer);
        },
      ),
      getListAccountsMockHandler({ accounts: [] }),
      getListPayeesMockHandler({ payees: [] }),
      http.put('*/api/recurring-transactions/:recurringTransactionId', () => {
        if (attempts++ === 0) return HttpResponse.error();
        current = { ...rent, title: 'Flat', version: 8 };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  },
  play: async (context) => {
    const { button, form } = await openDialog(context, name);
    const save = await form.findByRole('button', { name: 'Save' });
    await context.userEvent.click(save);
    await form.findByRole('alert');
    await context.userEvent.click(save);

    await dialogsClosed();
    await expect(button).toBeVisible();
    await expect(button).toHaveFocus();
    await expect(
      await context.canvas.findByRole('heading', { name: 'Flat' }),
    ).toBeVisible();
    await expect(button).toHaveFocus();
  },
});
