import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { TransactionForm } from './transaction-form';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', currency: 'EUR' };
const yen = { id: '3', name: 'Yen', currency: 'JPY' };

const meta = preview.meta({
  title: 'Transactions/TransactionForm',
  component: TransactionForm,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    }),
  ],
  args: {
    accounts: [visa, wallet],
    accountId: wallet.id,
    today: '2026-12-31',
    errors: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    saving: false,
    returnTo: '/accounts/1',
    submitted: fn(),
    deleted: fn(),
  },
});

export const Expense = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Date')).toHaveValue('2026-12-31');
    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveAccessibleDescription(
      'In EUR, without a sign, for example 1,234.56.',
    );

    await userEvent.type(amount, '1,212.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Rent');
    await userEvent.type(canvas.getByLabelText('Payee'), 'Landlord');
    await userEvent.type(canvas.getByLabelText('Description'), 'December');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: -121250,
      date: '2026-12-31',
      title: 'Rent',
      payee: 'Landlord',
      description: 'December',
    });
    await expect(
      canvas.queryByRole('button', { name: 'Delete transaction' }),
    ).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
  },
});

export const Income = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.type(canvas.getByLabelText('Amount'), '3000');
    const date = canvas.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-01');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ amount: 300000, date: '2026-12-01' }),
    );
  },
});

/** Amounts are read in the currency of the chosen Account, and nothing that was entered is lost by choosing another. */
export const OtherAccount = meta.story({
  args: { accounts: [visa, wallet, yen], accountId: undefined },
  play: async ({ args, canvas, userEvent }) => {
    const account = canvas.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Visa');
    await expect(
      [...account.querySelectorAll('option')].map((option) => option.text),
    ).toEqual(['Visa', 'Wallet', 'Yen']);
    const amount = canvas.getByLabelText('Amount');
    await userEvent.type(amount, '500');
    await userEvent.type(canvas.getByLabelText('Title'), 'Tea');

    await userEvent.selectOptions(account, 'Yen');
    await expect(amount).toHaveAccessibleDescription(
      'In JPY, without a sign, for example 123,456.',
    );
    await expect(canvas.getByLabelText('Title')).toHaveValue('Tea');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ accountId: '3', amount: -500, title: 'Tea' }),
    );
  },
});

/** Everything goes to the API, which says what is wrong. */
export const LeftEmpty = meta.story({
  args: { today: null },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: null,
      date: null,
      title: '',
      payee: '',
      description: '',
    });
  },
});

/** The API gets no amount and reports it as missing, along with everything else. The form knows better why. */
export const UnreadableAmount = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'amount.missing', params: {} },
      { reason: 'invalidInput', code: 'title.missing', params: {} },
    ],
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
      await expect(
        canvas.getAllByRole('listitem').map((item) => item.textContent?.trim()),
      ).toEqual([message, 'Enter a title.']);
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
      { reason: 'invalidInput', code: 'date.missing', params: {} },
      {
        reason: 'invalidInput',
        code: 'date.tooEarly',
        params: { min: '1900-01-01' },
      },
      {
        reason: 'invalidInput',
        code: 'date.tooLate',
        params: { max: '2026-12-31' },
      },
      { reason: 'invalidInput', code: 'title.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'payee.tooLong', params: { max: 100 } },
      {
        reason: 'invalidInput',
        code: 'description.tooLong',
        params: { max: 5000 },
      },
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
      'Enter a date.',
      "The date can't be before 01.01.1900.",
      "The date can't be after 31.12.2026.",
      'The title can have at most 100 characters.',
      'The payee can have at most 100 characters.',
      'The description can have at most 5000 characters.',
      "Kontorfish doesn't know your time zone. Choose another one in your Preferences.",
      'Kontorfish rejected your input. Check it and try again.',
    ]);
  },
});

const groceries = {
  amount: -123450,
  date: '2026-12-01',
  title: 'Groceries',
  payee: 'Corner shop',
  description: 'Bread\nand cheese',
};

export const Edit = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByText(/recurring/)).toBeNull();
    await expect(
      canvas.getByRole('heading', { name: 'Edit transaction' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('1,234.50');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith({
      accountId: '1',
      ...groceries,
    });

    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.clear(canvas.getByLabelText('Description'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith({
      ...groceries,
      accountId: '1',
      amount: 123450,
      description: '',
    });
  },
});

export const MoveToAnotherAccount = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByLabelText('Account'), 'Visa');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...groceries,
      accountId: '2',
    });
  },
});

/** The transaction can have another title than the recurring one by now. */
export const FromRecurringTransaction = meta.story({
  args: {
    transaction: groceries,
    recurringTransaction: { id: 'x', title: 'Weekly box' },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^\s*Created by the recurring transaction:/),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Weekly box' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x\/edit$/),
    );
    await expect(canvas.getByLabelText('Title')).toHaveValue('Groceries');
  },
});

export const EditIncome = meta.story({
  args: {
    transaction: { ...groceries, amount: 5, payee: null, description: null },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Income')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('0.05');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...groceries,
      accountId: '1',
      amount: 5,
      payee: '',
      description: '',
    });
  },
});

export const Delete = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete transaction' });
    await userEvent.click(open);
    await expect(
      await canvas.findByRole('dialog', { name: 'Delete “Groceries”?' }),
    ).toHaveAccessibleDescription("This can't be undone.");
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    // Gone, not only closed: the form answers only once the dialog's close event has fired.
    await waitFor(() =>
      expect(canvas.queryByRole('dialog', { hidden: true })).toBeNull(),
    );
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(open).toHaveFocus();

    await userEvent.click(open);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() => expect(args.deleted).toHaveBeenCalledOnce());
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

export const NotDeleted = meta.story({
  args: {
    transaction: groceries,
    errors: [{ reason: 'notDeleted' }, { reason: 'missing' }],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole('listitem').map((item) => item.textContent?.trim()),
    ).toEqual([
      "Your transaction couldn't be deleted. Check your connection and try again.",
      "Your changes couldn't be saved, because this transaction doesn't exist any more.",
    ]);
  },
});

export const Outdated = meta.story({
  args: { transaction: groceries, errors: [{ reason: 'outdated' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This transaction has been changed in the meantime',
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { transaction: groceries, errors: [{ reason: 'maybeDeleted' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your transaction may have been deleted or not',
    );
  },
});

export const MaybeSaved = meta.story({
  args: { errors: [{ reason: 'maybeSaved' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your transaction may have been saved or not',
    );
  },
});

export const Saving = meta.story({
  args: { saving: true, transaction: groceries },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Delete transaction' }),
    ).toBeDisabled();
  },
});

export const BeforeStart = meta.story({
  args: { errors: [{ reason: 'beforeStart', start: '2026-12-01' }] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const date = canvas.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-30');
    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    const save = canvas.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    const entered = {
      accountId: '1',
      amount: -350,
      date: '2026-11-30',
      title: 'Coffee',
      payee: '',
      description: '',
    };
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(entered);
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Save it before the Account starts?',
      }),
    ).toHaveAccessibleDescription(
      'This Account starts on 01.12.2026. If its starting balance already includes this transaction, it counts twice. To avoid that, correct the starting balance.',
    );
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Go back' }));
    // Gone, not only closed: the form answers only once the dialog's close event has fired.
    await waitFor(() =>
      expect(canvas.queryByRole('dialog', { hidden: true })).toBeNull(),
    );
    await expect(canvas.getByLabelText('Title')).toHaveValue('Coffee');
    await expect(date).toHaveValue('2026-11-30');
    await expect(args.submitted).toHaveBeenCalledOnce();

    await userEvent.click(save);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Save anyway' }),
    );

    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith({
        ...entered,
        acceptBeforeStart: true,
      }),
    );
    await expect(args.submitted).toHaveBeenCalledTimes(3);
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
});
