import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import { RecurringTransactionForm } from './recurring-transaction-form';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const yen = { id: '2', name: 'Yen', currency: 'JPY' };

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
      payee: 'Landlord',
      description: 'Flat 3',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: '2026-12-31',
      endDate: null,
    });
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions$/),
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
        firstDate: '2027-01-15',
        endDate: '2027-12-31',
      }),
    );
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
      payee: '',
      description: '',
      intervalCount: null,
      intervalUnit: 'months',
      firstDate: null,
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
      { reason: 'invalidInput', code: 'amount.zero', params: {} },
      {
        reason: 'invalidInput',
        code: 'amount.tooLarge',
        params: { max: 1_000_000_000_000, currency: 'EUR' },
      },
      { reason: 'invalidInput', code: 'title.missing', params: {} },
      { reason: 'invalidInput', code: 'title.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'payee.tooLong', params: { max: 100 } },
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
      "The amount can't be 0.",
      'The amount can be at most € 10,000,000,000.00.',
      'Enter a title.',
      'The title can have at most 100 characters.',
      'The payee can have at most 100 characters.',
      'The description can have at most 5000 characters.',
      'Enter the interval as a whole number.',
      'The number in the interval has to be from 1 to 100.',
      'Choose weeks, months or years.',
      'Enter the first date.',
      "The first date can't be before today, 31.12.2026.",
      "The first date can't be after 31.12.2036.",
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

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
  },
});
