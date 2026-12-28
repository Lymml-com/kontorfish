import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { StartingBalanceForm } from './starting-balance-form';

const meta = preview.meta({
  title: 'Transactions/StartingBalanceForm',
  component: StartingBalanceForm,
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
    account: { id: '1', name: 'Wallet', currency: 'EUR' },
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

/** For an Account without one. */
export const Add = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Add a starting balance' }),
    ).toBeVisible();
    await expect(canvas.getByText('Account: Wallet')).toBeVisible();
    await expect(canvas.getByLabelText('Date')).toHaveValue('2026-12-31');
    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveAccessibleDescription(
      'In EUR, for example 1,234.56, negative if you owe money.',
    );
    await expect(canvas.queryByLabelText('Title')).toBeNull();
    await expect(canvas.queryByLabelText('Expense')).toBeNull();

    await userEvent.type(amount, '-1,212.50');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      amount: -121250,
      date: '2026-12-31',
    });
    await expect(
      canvas.queryByRole('button', { name: 'Delete starting balance' }),
    ).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
  },
});

/** Everything goes to the API, which says what is wrong. */
export const LeftEmpty = meta.story({
  args: { today: null },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      amount: null,
      date: null,
    });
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
      { reason: 'invalidInput', code: 'startingBalance.exists', params: {} },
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
      "The date can't be before 01.01.1900.",
      "The date can't be after 31.12.2026.",
      'This Account already has a starting balance. Correct that one instead.',
    ]);
  },
});

const startingBalance = { amount: -123450, date: '2026-12-01' };

export const Correct = meta.story({
  args: { startingBalance },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Correct the starting balance' }),
    ).toBeVisible();
    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveValue('-1,234.50');
    await expect(canvas.getByLabelText('Date')).toHaveValue('2026-12-01');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith(startingBalance);

    await userEvent.clear(amount);
    await userEvent.type(amount, '50');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith({
      ...startingBalance,
      amount: 5000,
    });
  },
});

export const Delete = meta.story({
  args: { startingBalance },
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', {
      name: 'Delete starting balance',
    });
    await userEvent.click(open);
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Delete the starting balance?',
      }),
    ).toHaveAccessibleDescription(
      "The Account then starts at zero. This can't be undone.",
    );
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

export const Failed = meta.story({
  args: {
    startingBalance,
    errors: [
      { reason: 'notSaved' },
      { reason: 'maybeSaved' },
      { reason: 'missing' },
      { reason: 'notDeleted' },
      { reason: 'maybeDeleted' },
      { reason: 'outdated' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole('listitem').map((item) => item.textContent?.trim()),
    ).toEqual([
      "The starting balance couldn't be saved. Check your connection and try again.",
      "Kontorfish got no answer, so the starting balance may have been saved or not. Check the Account's transactions before you try again.",
      "Your changes couldn't be saved, because this Account has no starting balance any more.",
      "The starting balance couldn't be deleted. Check your connection and try again.",
      'Kontorfish got no answer, so the starting balance may have been deleted or not. Try again.',
      'The starting balance has been changed in the meantime, so nothing was saved or deleted. Go back to the Account and open it again to see its current state.',
    ]);
  },
});

export const Saving = meta.story({
  args: { saving: true, startingBalance },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(save);

    const open = canvas.getByRole('button', {
      name: 'Delete starting balance',
    });
    await expect(open).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(open);

    await expect(args.submitted).not.toHaveBeenCalled();
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const BeforeStart = meta.story({
  args: {
    startingBalance: { amount: 10000, date: '2026-11-01' },
    errors: [{ reason: 'beforeStart', start: '2026-12-01' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const date = canvas.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-01');
    const save = canvas.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    const entered = { amount: 10000, date: '2026-12-01' };
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(entered);
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Start the Account after some of its transactions?',
      }),
    ).toHaveAccessibleDescription(
      "With this date, the Account starts on 01.12.2026, after transactions that the starting balance may already include. They would then count twice. To avoid that, correct the amount so that it doesn't include them.",
    );
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Go back' }));
    // Gone, not only closed: the form answers only once the dialog's close event has fired.
    await waitFor(() =>
      expect(canvas.queryByRole('dialog', { hidden: true })).toBeNull(),
    );
    await expect(date).toHaveValue('2026-12-01');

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
  },
});
