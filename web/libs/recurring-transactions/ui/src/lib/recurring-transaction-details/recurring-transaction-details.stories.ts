import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import { RecurringTransactionDetails } from './recurring-transaction-details';

const rent = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -121250,
  title: 'Rent',
  payee: { id: 'p', name: 'Landlord' },
  otherAccount: null,
  description: 'Contract 12:\nground floor',
  intervalCount: 1,
  intervalUnit: 'months' as const,
  nextDate: '2026-12-31',
  endDate: null as string | null,
};

const toSavings = {
  ...rent,
  payee: null,
  otherAccount: { id: '4', name: 'Savings' },
};

/** Each term with its text, as the page lists them. */
const details = (canvas: { getAllByRole: (role: string) => HTMLElement[] }) => {
  const texts = (role: string) =>
    canvas
      .getAllByRole(role)
      .map(({ textContent }) => textContent?.trim().replace(/\s+/g, ' '));
  const definitions = texts('definition');
  return texts('term').map((term, index) => [term, definitions[index]]);
};

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionDetails',
  component: RecurringTransactionDetails,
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
    recurringTransaction: rent,
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    error: null,
    busy: false,
    edit: fn(),
    deleted: fn(),
  },
});

export const Expense = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Rent' })).toBeVisible();
    await expect(details(canvas)).toEqual([
      ['Amount', '-€ 1,212.50'],
      ['Type', 'Expense'],
      ['Account', 'Wallet'],
      ['Payee', 'Landlord'],
      ['Description', 'Contract 12: ground floor'],
      ['Interval', 'Every month'],
      ['Next date', '31.12.2026'],
    ]);
    const description = canvas.getByText(/^Contract 12/);
    await expect(description.innerText).toBe('Contract 12:\nground floor');
    await expect(canvas.getByRole('link', { name: 'Wallet' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Landlord' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/p$/));
    await expect(canvas.getAllByRole('link')).toHaveLength(2);
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
});

export const IncomeWithoutPayeeAndDescription = meta.story({
  args: {
    recurringTransaction: {
      ...rent,
      amount: 5,
      payee: null,
      description: null,
    },
  },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toEqual([
      ['Amount', '€ 0.05'],
      ['Type', 'Income'],
      ['Account', 'Wallet'],
      ['Payee', 'Unknown payee'],
      ['Interval', 'Every month'],
      ['Next date', '31.12.2026'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Unknown payee' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/unknown$/));
  },
});

export const WithEndDate = meta.story({
  args: {
    recurringTransaction: {
      ...rent,
      intervalCount: 2,
      intervalUnit: 'weeks',
      endDate: '2026-12-31',
    },
  },
  play: async ({ canvas }) => {
    await expect(details(canvas).slice(-3)).toEqual([
      ['Interval', 'Every 2 weeks'],
      ['Next date', '31.12.2026'],
      ['End date', '31.12.2026'],
    ]);
  },
});

/** Its next date is after its end date, and so is never due. */
export const Ended = meta.story({
  args: { recurringTransaction: { ...rent, endDate: '2026-12-30' } },
  play: async ({ canvas }) => {
    await expect(details(canvas).slice(-2)).toEqual([
      ['Next date', 'Ended'],
      ['End date', '30.12.2026'],
    ]);
  },
});

export const TransferToAnotherAccount = meta.story({
  args: { recurringTransaction: toSavings },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toContainEqual(['Type', 'Transfer']);
    await expect(details(canvas)).toContainEqual(['To', 'Savings']);
    await expect(canvas.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/4$/),
    );
    await expect(canvas.queryByText('Unknown payee')).toBeNull();
  },
});

export const TransferFromAnotherAccount = meta.story({
  args: { recurringTransaction: { ...toSavings, amount: 20000 } },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toContainEqual(['Type', 'Transfer']);
    await expect(details(canvas)).toContainEqual(['From', 'Savings']);
  },
});

export const Delete = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', {
      name: 'Delete recurring transaction',
    });
    await userEvent.click(open);
    await expect(
      await screen.findByRole('dialog', { name: 'Delete “Rent”?' }),
    ).toHaveAccessibleDescription(
      "The transactions it has already created stay. This can't be undone.",
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(open).toHaveFocus();

    await userEvent.click(open);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(args.deleted).toHaveBeenCalledExactlyOnceWith(
        args.recurringTransaction,
      ),
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const Edit = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit recurring transaction' }),
    );

    await expect(args.edit).toHaveBeenCalledOnce();
  },
});

export const Busy = meta.story({
  args: { busy: true },
  play: async ({ args, canvas, userEvent }) => {
    for (const name of [
      'Edit recurring transaction',
      'Delete recurring transaction',
    ]) {
      const button = canvas.getByRole('button', { name });
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(button);
    }

    await expect(args.edit).not.toHaveBeenCalled();
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const NotDeleted = meta.story({
  args: { error: 'notDeleted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transaction couldn't be deleted. Check your connection and try again.",
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { error: 'maybeDeleted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your recurring transaction may have been deleted or not',
    );
  },
});

export const Outdated = meta.story({
  args: { error: 'outdated' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This recurring transaction has been changed in the meantime, for example because it was due, so nothing was deleted. This is its current state.',
    );
  },
});
