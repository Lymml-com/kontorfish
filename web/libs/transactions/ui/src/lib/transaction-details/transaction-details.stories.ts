import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { TransactionDetails } from './transaction-details';

const groceries = {
  id: 'a',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -121250,
  date: '2026-12-31',
  title: 'Groceries',
  payee: { id: 'p', name: 'Corner shop' },
  otherAccount: null,
  otherSide: null,
  description: 'For the party:\nbread and cheese',
  recurringTransaction: null,
};
const toSavings = {
  ...groceries,
  title: 'Savings plan',
  payee: null,
  otherAccount: { id: '4', name: 'Savings' },
  otherSide: { id: 'b', date: '2027-01-02', title: 'From wallet' },
};

interface Queries {
  getAllByRole: (role: string) => HTMLElement[];
  getByRole: (role: string, options: { name: string }) => HTMLElement;
}

/** The section about the other side of a transfer. */
const otherSide = (canvas: Queries) =>
  within(
    canvas.getByRole('region', { name: 'Transaction in the other Account' }),
  );

/** Each term with its text, as the page lists them. */
const details = (canvas: Pick<Queries, 'getAllByRole'>) => {
  const texts = (role: string) =>
    canvas
      .getAllByRole(role)
      .map(({ textContent }) => textContent?.trim().replace(/\s+/g, ' '));
  const definitions = texts('definition');
  return texts('term').map((term, index) => [term, definitions[index]]);
};

const meta = preview.meta({
  title: 'Transactions/TransactionDetails',
  component: TransactionDetails,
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
    transaction: groceries,
    today: '2026-12-31',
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
    await expect(
      canvas.getByRole('heading', { name: 'Groceries' }),
    ).toBeVisible();
    await expect(details(canvas)).toEqual([
      ['Amount', '-€ 1,212.50'],
      ['Type', 'Expense'],
      ['Date', '31.12.2026'],
      ['Account', 'Wallet'],
      ['Payee', 'Corner shop'],
      ['Description', 'For the party: bread and cheese'],
    ]);
    const description = canvas.getByText(/^For the party/);
    await expect(description.innerText).toBe(
      'For the party:\nbread and cheese',
    );
    await expect(canvas.getByRole('link', { name: 'Wallet' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Corner shop' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/p$/));
    await expect(canvas.getAllByRole('link')).toHaveLength(2);
    await expect(
      canvas.queryByRole('region', {
        name: 'Transaction in the other Account',
      }),
    ).toBeNull();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
});

export const IncomeWithoutPayeeAndDescription = meta.story({
  args: {
    transaction: { ...groceries, amount: 5, payee: null, description: null },
  },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toEqual([
      ['Amount', '€ 0.05'],
      ['Type', 'Income'],
      ['Date', '31.12.2026'],
      ['Account', 'Wallet'],
      ['Payee', 'Unknown payee'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Unknown payee' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/unknown$/));
  },
});

export const Upcoming = meta.story({
  args: { today: '2026-12-30' },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toContainEqual([
      'Date',
      '31.12.2026 Upcoming',
    ]);
  },
});

/** The transaction can have another title than the recurring one by now. */
export const FromRecurringTransaction = meta.story({
  args: {
    transaction: {
      ...groceries,
      recurringTransaction: { id: 'x', title: 'Weekly box' },
    },
  },
  play: async ({ canvas }) => {
    await expect(details(canvas)).toContainEqual([
      'Recurring transaction',
      'Weekly box',
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Weekly box' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x$/),
    );
  },
});

export const TransferToAnotherAccount = meta.story({
  args: { transaction: toSavings },
  play: async ({ canvas }) => {
    await expect(details(canvas).slice(0, 4)).toEqual([
      ['Amount', '-€ 1,212.50'],
      ['Type', 'Transfer'],
      ['Date', '31.12.2026'],
      ['Account', 'Wallet'],
    ]);
    const other = otherSide(canvas);
    await expect(details(other)).toEqual([
      ['To', 'Savings'],
      ['Date', '02.01.2027'],
      ['Title', 'From wallet'],
    ]);
    await expect(other.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/4$/),
    );
    await expect(
      other.getByRole('link', { name: 'From wallet' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/transactions\/b$/));
    await expect(
      canvas.getByRole('button', { name: 'Edit transfer' }),
    ).toBeVisible();
    await expect(canvas.queryByText('Unknown payee')).toBeNull();
  },
});

/** The confirmation names both Accounts in the direction of the money. */
export const TransferFromAnotherAccount = meta.story({
  args: { transaction: { ...toSavings, amount: 20000 } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(details(canvas)).toContainEqual(['Type', 'Transfer']);
    await expect(details(otherSide(canvas))).toContainEqual([
      'From',
      'Savings',
    ]);

    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete transfer' }),
    );
    await expect(
      await screen.findByRole('dialog', { name: 'Delete “Savings plan”?' }),
    ).toHaveAccessibleDescription(
      "This deletes the transaction in “Savings” and the one in “Wallet”. This can't be undone.",
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(args.deleted).toHaveBeenCalledExactlyOnceWith(args.transaction),
    );
  },
});

export const Edit = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit transaction' }),
    );

    await expect(args.edit).toHaveBeenCalledOnce();
  },
});

export const TransferWithTheSameDateAndTitle = meta.story({
  args: {
    transaction: {
      ...toSavings,
      otherSide: { id: 'b', date: toSavings.date, title: toSavings.title },
    },
  },
  play: async ({ canvas }) => {
    await expect(details(otherSide(canvas))).toEqual([
      ['To', 'Savings'],
      ['Date', '31.12.2026'],
      ['Title', 'Savings plan'],
    ]);
  },
});

export const Delete = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete transaction' });
    await userEvent.click(open);
    await expect(
      await screen.findByRole('dialog', { name: 'Delete “Groceries”?' }),
    ).toHaveAccessibleDescription("This can't be undone.");
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(open).toHaveFocus();

    await userEvent.click(open);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(args.deleted).toHaveBeenCalledExactlyOnceWith(args.transaction),
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const Busy = meta.story({
  args: { busy: true },
  play: async ({ args, canvas, userEvent }) => {
    for (const name of ['Edit transaction', 'Delete transaction']) {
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
      "Your transaction couldn't be deleted. Check your connection and try again.",
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { error: 'maybeDeleted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your transaction may have been deleted or not',
    );
  },
});

export const Outdated = meta.story({
  args: { error: 'outdated' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This transaction has been changed in the meantime, so nothing was deleted. This is its current state.',
    );
  },
});
