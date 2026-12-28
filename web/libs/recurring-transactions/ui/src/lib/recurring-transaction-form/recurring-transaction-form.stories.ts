import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import {
  EditedRecurringTransactionView,
  RecurringTransactionForm,
} from './recurring-transaction-form';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const yen = { id: '2', name: 'Yen', currency: 'JPY' };
const savings = { id: '3', name: 'Savings', currency: 'EUR' };
const visa = { id: '4', name: 'Visa', currency: 'EUR' };

const withoutOtherAccount = expect.not.objectContaining({
  otherAccountId: expect.anything(),
});

const existing = 'This payee already exists.';
const isNew = 'This is a new payee.';

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionForm',
  component: RecurringTransactionForm,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
      ],
    }),
  ],
  args: {
    accounts: [wallet, yen],
    today: '2026-12-31',
    errors: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    saving: false,
    returnTo: '/recurring-transactions',
    submitted: fn(),
    deleted: fn(),
  },
});

export const Expense = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Every')).toHaveValue(1);
    await expect(
      canvas.getByLabelText('Weeks, months or years'),
    ).toHaveDisplayValue('months');
    await expect(canvas.getByLabelText('First date')).toHaveValue('2026-12-31');
    await expect(canvas.getByLabelText('End date')).toHaveValue('');
    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveAccessibleDescription(
      'In EUR, without a sign, for example 1,234.56.',
    );

    await userEvent.type(amount, '1,212.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Rent');
    await userEvent.type(canvas.getByLabelText('Payee'), 'Landlord');
    await userEvent.type(canvas.getByLabelText('Description'), 'Flat 3');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: -121250,
      title: 'Rent',
      payeeName: 'Landlord',
      description: 'Flat 3',
      intervalCount: 1,
      intervalUnit: 'months',
      date: '2026-12-31',
      endDate: null,
    });
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions$/),
    );
    await expect(canvas.queryByRole('button', { name: /Delete/ })).toBeNull();
  },
});

/** Instead of a payee, one of the other Accounts with the same currency can be picked, and the form says what that does. */
export const PickedAccount = meta.story({
  args: {
    accounts: [wallet, savings, yen],
    payees: [{ id: 'p-rewe', name: 'Rewe' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveAccessibleDescription(
      /^Optional\. For a transfer, type or pick one of your Accounts\.\s*$/,
    );
    await userEvent.type(canvas.getByLabelText('Amount'), '50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Savings plan');
    await userEvent.click(payee);
    await expect(
      within(canvas.getByRole('listbox'))
        .getAllByRole('option')
        .map((option) => option.textContent?.trim()),
    ).toEqual(['Savings', 'Rewe']);
    await userEvent.click(
      within(canvas.getByRole('listbox')).getByRole('option', {
        name: 'Savings',
      }),
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This makes transfers: each day it is due, Kontorfish also adds a transaction with the opposite amount to “Savings”.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: -5000,
      title: 'Savings plan',
      otherAccountId: '3',
      description: '',
      intervalCount: 1,
      intervalUnit: 'months',
      date: '2026-12-31',
      endDate: null,
    });
  },
});

/** Typing the name of an Account is the same as picking it, also for income. */
export const TypedAccount = meta.story({
  args: {
    accounts: [wallet, savings],
    payees: [{ id: 'p-rewe', name: 'Rewe' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.type(canvas.getByLabelText('Amount'), '50');
    await userEvent.type(payee, 'savings');
    await expect(status).toHaveTextContent('to “Savings”.');
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({
        amount: 5000,
        otherAccountId: '3',
      }),
    );

    await userEvent.type(payee, ' bank');
    await expect(status).toHaveTextContent(isNew);
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'savings bank' }),
    );
    await expect(args.submitted).toHaveBeenLastCalledWith(withoutOtherAccount);
  },
});

/** A payee can have the name of an Account. Picking it means the payee. */
export const PickedPayeeNamedLikeAnAccount = meta.story({
  args: {
    accounts: [wallet, savings],
    payees: [{ id: 'p-savings', name: 'Savings' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Payees' })).getByRole(
        'option',
        { name: 'Savings' },
      ),
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payeeId: 'p-savings' }),
    );
    await expect(args.submitted).toHaveBeenCalledWith(withoutOtherAccount);
  },
});

export const PickedPayee = meta.story({
  args: {
    payees: [
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await userEvent.type(payee, 'land');
    await userEvent.click(canvas.getByRole('option', { name: 'Landlord' }));
    await expect(payee).toHaveValue('Landlord');
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payeeId: 'p-landlord' }),
    );
  },
});

/** Typing an existing payee's name is the same as picking it, whatever the case. */
export const TypedPayee = meta.story({
  args: {
    payees: [
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ],
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'rewe');
    await expect(status).toHaveTextContent(existing);
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining(existing),
    );
    await expect(canvasElement.querySelector('svg')).toBeVisible();

    await userEvent.type(payee, 'e');
    await expect(status).toHaveTextContent(isNew);
    await expect(canvasElement.querySelector('svg')).toBeVisible();
  },
});

/** Enter picks the active suggestion, and submits the form only without one. */
export const PayeeByKeyboard = meta.story({
  args: {
    payees: [
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    payee.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await expect(payee).toHaveValue('Landlord');
    await expect(args.submitted).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payeeId: 'p-landlord' }),
    );
  },
});

/** Any text is accepted, and none is called new. */
export const PayeesNotLoaded = meta.story({
  args: { payees: null },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Payee' }),
      'Landlord',
    );
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payeeName: 'Landlord' }),
    );
  },
});

/** The amount is read in the currency of the chosen Account. */
export const IncomeInAnotherCurrency = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByLabelText('Account'), 'Yen');
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.type(canvas.getByLabelText('Amount'), '3000');
    const every = canvas.getByLabelText('Every');
    await userEvent.clear(every);
    await userEvent.type(every, '2');
    await userEvent.selectOptions(
      canvas.getByLabelText('Weeks, months or years'),
      'weeks',
    );
    const firstDate = canvas.getByLabelText('First date');
    await userEvent.clear(firstDate);
    await userEvent.type(firstDate, '2027-01-15');
    await userEvent.type(canvas.getByLabelText('End date'), '2027-12-31');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        accountId: '2',
        amount: 3000,
        intervalCount: 2,
        intervalUnit: 'weeks',
        date: '2027-01-15',
        endDate: '2027-12-31',
      }),
    );
  },
});

const salary: EditedRecurringTransactionView = {
  account: savings,
  amount: 250000,
  title: 'Salary',
  payee: { id: 'p-employer', name: 'Employer' },
  description: 'Net\npay',
  intervalCount: 2,
  intervalUnit: 'weeks',
  nextDate: '2027-02-28',
  endDate: '2027-12-31',
};

/** It starts with everything that was saved. */
export const Edit = meta.story({
  args: {
    accounts: [wallet, savings],
    payees: [
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-employer', name: 'Employer' },
    ],
    recurringTransaction: salary,
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit recurring transaction' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Employer');
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
    await expect(canvas.queryByLabelText('First date')).toBeNull();
    await expect(canvas.getByLabelText('Next date')).toHaveValue('2027-02-28');
    await expect(canvas.getByLabelText('End date')).toHaveAccessibleDescription(
      'Optional. The last day it can be due. A day before the next date ends it.',
    );
    const save = canvas.getByRole('button', { name: 'Save' });

    await userEvent.click(save);
    const unchanged = {
      accountId: '3',
      amount: 250000,
      title: 'Salary',
      payeeId: 'p-employer',
      description: 'Net\npay',
      intervalCount: 2,
      intervalUnit: 'weeks',
      date: '2027-02-28',
      endDate: '2027-12-31',
    };
    await expect(args.submitted).toHaveBeenLastCalledWith(unchanged);

    await userEvent.selectOptions(canvas.getByLabelText('Account'), 'Wallet');
    await userEvent.click(canvas.getByLabelText('Expense'));
    await userEvent.clear(canvas.getByLabelText('End date'));
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith({
      ...unchanged,
      accountId: '1',
      amount: -250000,
      endDate: null,
    });
  },
});

const missingPayee = {
  accounts: [savings],
  // Loaded again after the payee was rejected.
  payees: [{ id: 'p-rewe', name: 'Rewe' }],
  recurringTransaction: salary,
  errors: [
    { reason: 'invalidInput' as const, code: 'payee.unknown', params: {} },
  ],
};

/** The message is at the field, and saving again adds the payee as a new one. */
export const PayeeIsGone = meta.story({
  args: missingPayee,
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "This payee doesn't exist any more. Pick another one, or save again to add it as a new one.",
    );
    await expect(payee).toBeInvalid();
    await expect(payee).toHaveValue('Employer');
    await expect(canvas.getByRole('status')).toHaveTextContent(isNew);
    await expect(canvas.queryByRole('listitem')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Salary', payeeName: 'Employer' }),
    );
  },
});

export const PayeeIsGoneInGerman = meta.story({
  args: missingPayee,
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'de',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
      ],
    }),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Diesen Zahlungspartner gibt es nicht mehr. Wähle einen anderen aus, oder speichere noch einmal, um ihn neu anzulegen.',
    );
  },
});

export const EditWithoutOptionalFields = meta.story({
  args: {
    accounts: [savings],
    recurringTransaction: {
      ...salary,
      payee: null,
      description: null,
      endDate: null,
    },
  },
  play: async ({ canvas }) => {
    for (const label of ['Payee', 'Description', 'End date']) {
      await expect(canvas.getByLabelText(label)).toHaveValue('');
    }
  },
});

const createdStay =
  'Transactions that it has already created stay as they are.';

const plan: EditedRecurringTransactionView = {
  ...salary,
  payee: null,
  otherAccount: { id: '1', name: 'Wallet' },
};

/** An existing one can start to make transfers. */
export const EditPayeeToAccount = meta.story({
  args: {
    accounts: [savings, wallet, yen],
    payees: [
      { id: 'p-employer', name: 'Employer' },
      { id: 'p-wallet', name: 'Wallet' },
    ],
    recurringTransaction: salary,
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    const status = canvas.getByRole('status');
    await expect(status).not.toHaveTextContent(createdStay);
    await userEvent.click(payee);
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Your Accounts' })).getByRole(
        'option',
        { name: 'Wallet' },
      ),
    );
    await expect(status).toHaveTextContent(
      `This makes transfers: each day it is due, Kontorfish also adds a transaction with the opposite amount to “Wallet”. ${createdStay}`,
    );
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining(createdStay),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        accountId: '3',
        otherAccountId: '1',
      }),
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

/** It starts with its other Account, which can become a different one, a payee or nothing. */
export const EditTransfer = meta.story({
  args: {
    accounts: [savings, wallet, visa],
    payees: [{ id: 'p-rewe', name: 'Rewe' }],
    recurringTransaction: plan,
  },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    const status = canvas.getByRole('status');
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(payee).toHaveValue('Wallet');
    await expect(status).toHaveTextContent('to “Wallet”.');
    await expect(status).not.toHaveTextContent(createdStay);
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ otherAccountId: '1' }),
    );

    await userEvent.clear(payee);
    await expect(status).toHaveTextContent(
      `Without one of your Accounts, this makes no more transfers. ${createdStay}`,
    );
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ payeeName: expect.anything() }),
    );
    await expect(args.submitted).toHaveBeenLastCalledWith(withoutOtherAccount);

    await userEvent.type(payee, 'visa');
    await expect(status).toHaveTextContent(`to “Visa”. ${createdStay}`);
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ otherAccountId: '4' }),
    );

    await userEvent.type(payee, ' bank');
    await expect(status).toHaveTextContent(createdStay);
    await expect(status).toHaveTextContent(isNew);
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: 'visa bank' }),
    );
    await expect(args.submitted).toHaveBeenLastCalledWith(withoutOtherAccount);

    await userEvent.clear(payee);
    await userEvent.type(payee, 'wallet');
    await expect(status).toHaveTextContent('to “Wallet”.');
    await expect(status).not.toHaveTextContent(createdStay);
  },
});

export const EditTransferInGerman = meta.story({
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'de',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
      ],
    }),
  ],
  args: {
    accounts: [savings, wallet, visa],
    recurringTransaction: plan,
  },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Zahlungspartner');
    const status = canvas.getByRole('status');
    await userEvent.clear(payee);
    await expect(status).toHaveTextContent(
      'Ohne eines deiner Konten entstehen damit keine Umbuchungen mehr. Transaktionen, die sie schon erstellt hat, bleiben, wie sie sind.',
    );
    await userEvent.type(payee, 'Visa');
    await expect(status).toHaveTextContent(
      'Damit entstehen Umbuchungen: An jedem Tag, an dem sie fällig ist, erfasst Kontorfish auch in „Visa“ eine Transaktion, mit umgekehrtem Betrag. Transaktionen, die sie schon erstellt hat, bleiben, wie sie sind.',
    );
  },
});

export const DeletingAsksFirst = meta.story({
  args: { accounts: [savings], recurringTransaction: salary },
  play: async ({ args, canvas, userEvent }) => {
    const title = canvas.getByLabelText('Title');
    await userEvent.type(title, ' raise');
    const button = canvas.getByRole('button', {
      name: 'Delete recurring transaction',
    });

    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete “Salary”?',
    });
    await expect(dialog).toHaveAccessibleDescription(
      "The transactions it has already created stay. This can't be undone.",
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(title).toHaveValue('Salary raise');

    await userEvent.click(button);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(args.deleted).toHaveBeenCalledOnce());
    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

/** Everything goes to the API, which says what is wrong. */
export const LeftEmpty = meta.story({
  args: { today: null },
  play: async ({ args, canvas, userEvent }) => {
    const every = canvas.getByLabelText('Every');
    const save = canvas.getByRole('button', { name: 'Save' });
    await userEvent.clear(every);
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith({
      accountId: '1',
      amount: null,
      title: '',
      description: '',
      intervalCount: null,
      intervalUnit: 'months',
      date: null,
      endDate: null,
    });

    await userEvent.type(every, '1.5');
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ intervalCount: null }),
    );
  },
});

/** The API gets no amount and reports it as missing. The form knows better why. */
export const UnreadableAmount = meta.story({
  args: {
    errors: [{ reason: 'invalidInput', code: 'amount.missing', params: {} }],
  },
  play: async ({ args, canvas, userEvent }) => {
    const amount = canvas.getByLabelText('Amount');
    for (const [text, message] of [
      ['abc', 'Enter the amount as a number like 1,234.56.'],
      [
        '-5',
        'Enter the amount without a sign, and choose whether it is an expense or income.',
      ],
      [
        '1.234',
        'The amount can have at most 2 decimal places. Enter it like 1,234.56.',
      ],
      ['99999999999999999', 'The amount is too large.'],
      [' ', 'Enter an amount.'],
    ]) {
      await userEvent.clear(amount);
      await userEvent.type(amount, text);
      await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

      await expect(args.submitted).toHaveBeenLastCalledWith(
        expect.objectContaining({ amount: null }),
      );
      await expect(canvas.getByRole('alert')).toHaveTextContent(message);
    }
  },
});

/** What the API rejects, with the values it sends for the messages in the User's formats. */
export const Rejected = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'account.unknown', params: {} },
      { reason: 'invalidInput', code: 'account.otherWorkspace', params: {} },
      { reason: 'invalidInput', code: 'account.otherCurrency', params: {} },
      { reason: 'invalidInput', code: 'amount.zero', params: {} },
      {
        reason: 'invalidInput',
        code: 'amount.tooLarge',
        params: { max: 1_000_000_000_000, currency: 'EUR' },
      },
      { reason: 'invalidInput', code: 'title.missing', params: {} },
      { reason: 'invalidInput', code: 'title.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'payee.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'otherAccount.same', params: {} },
      { reason: 'invalidInput', code: 'otherAccount.unknown', params: {} },
      {
        reason: 'invalidInput',
        code: 'otherAccount.otherWorkspace',
        params: {},
      },
      {
        reason: 'invalidInput',
        code: 'otherAccount.otherCurrency',
        params: {},
      },
      { reason: 'invalidInput', code: 'payee.idAndName', params: {} },
      { reason: 'invalidInput', code: 'payee.withOtherAccount', params: {} },
      {
        reason: 'invalidInput',
        code: 'description.tooLong',
        params: { max: 5000 },
      },
      { reason: 'invalidInput', code: 'intervalCount.missing', params: {} },
      {
        reason: 'invalidInput',
        code: 'intervalCount.outOfRange',
        params: { min: 1, max: 100 },
      },
      { reason: 'invalidInput', code: 'intervalUnit.missing', params: {} },
      { reason: 'invalidInput', code: 'firstDate.missing', params: {} },
      {
        reason: 'invalidInput',
        code: 'firstDate.beforeToday',
        params: { min: '2026-12-31' },
      },
      {
        reason: 'invalidInput',
        code: 'firstDate.tooLate',
        params: { max: '2036-12-31' },
      },
      { reason: 'invalidInput', code: 'nextDate.missing', params: {} },
      {
        reason: 'invalidInput',
        code: 'nextDate.beforeToday',
        params: { min: '2026-12-31' },
      },
      {
        reason: 'invalidInput',
        code: 'nextDate.alreadyHandled',
        params: { last: '2026-12-31' },
      },
      {
        reason: 'invalidInput',
        code: 'nextDate.tooLate',
        params: { max: '2036-12-31' },
      },
      { reason: 'invalidInput', code: 'endDate.beforeFirstDate', params: {} },
      { reason: 'invalidInput', code: 'timeZone.unknown', params: {} },
      { reason: 'invalidInput' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('listitem')
        .map((item) => item.textContent?.trim().replace(/\s/g, ' ')),
    ).toEqual([
      "This Account doesn't exist any more. Choose another one.",
      'This Account is in another Workspace. Choose another one.',
      'This Account has another currency. Choose another one.',
      "The amount can't be 0.",
      'The amount can be at most € 10,000,000,000.00.',
      'Enter a title.',
      'The title can have at most 100 characters.',
      'The payee can have at most 100 characters.',
      'A transfer needs two different Accounts. Pick another one.',
      "The Account you picked doesn't exist any more. Pick another one.",
      'The Account you picked is in another Workspace. Pick another one.',
      'The Account you picked has another currency. Pick another one.',
      'Enter the payee only once.',
      'Enter a payee or pick an Account, not both.',
      'The description can have at most 5000 characters.',
      'Enter the interval as a whole number.',
      'The number in the interval has to be from 1 to 100.',
      'Choose weeks, months or years.',
      'Enter the first date.',
      "The first date can't be before today, 31.12.2026.",
      "The first date can't be after 31.12.2036.",
      'Enter the next date.',
      "The next date can't be before today, 31.12.2026.",
      'The next date has to be after 31.12.2026, because it was already due on that day.',
      "The next date can't be after 31.12.2036.",
      "The end date can't be before the first date.",
      "Kontorfish doesn't know your time zone. Choose another one in your Preferences.",
      'Kontorfish rejected your input. Check it and try again.',
    ]);
  },
});

export const MaybeSaved = meta.story({
  args: { errors: [{ reason: 'maybeSaved' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your recurring transaction may have been saved or not',
    );
  },
});

export const NotSaved = meta.story({
  args: { errors: [{ reason: 'notSaved' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transaction couldn't be saved.",
    );
  },
});

export const NotDeleted = meta.story({
  args: { errors: [{ reason: 'notDeleted' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transaction couldn't be deleted.",
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { errors: [{ reason: 'maybeDeleted' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your recurring transaction may have been deleted or not',
    );
  },
});

export const Saving = meta.story({
  args: {
    accounts: [savings],
    recurringTransaction: salary,
    saving: true,
  },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(save);

    const open = canvas.getByRole('button', { name: /Delete/ });
    await expect(open).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(open);

    await expect(args.submitted).not.toHaveBeenCalled();
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

/** It was deleted while its form was open. */
export const Missing = meta.story({
  args: {
    accounts: [savings],
    recurringTransaction: salary,
    errors: [{ reason: 'missing' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "this recurring transaction doesn't exist any more",
    );
  },
});

export const Outdated = meta.story({
  args: {
    accounts: [savings],
    recurringTransaction: salary,
    errors: [{ reason: 'outdated' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This recurring transaction has been changed in the meantime',
    );
  },
});
