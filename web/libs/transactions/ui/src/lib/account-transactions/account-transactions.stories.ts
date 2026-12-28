import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import {
  Language,
  provideTranslations,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { applicationConfig, Decorator } from '@storybook/angular-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { TransactionView } from '../transaction-list/transaction-list';
import { AccountTransactions } from './account-transactions';

/** The width of a small phone. */
const inPhoneWidth: Decorator = (story) => {
  const { template, ...rest } = story();
  return {
    ...rest,
    template: `<div style="width: 320px">${template}</div>`,
  };
};

const isCutOff = ({ scrollWidth, clientWidth }: HTMLElement) =>
  scrollWidth > clientWidth;

const providers = (language: Language) =>
  applicationConfig({
    providers: [
      provideRouter([]),
      provideTranslations(
        () => language,
        sharedTranslations,
        transactionsTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'Transactions/AccountTransactions',
  component: AccountTransactions,
  decorators: [providers('en')],
  args: {
    account: {
      id: '1',
      name: 'Wallet',
      currency: 'EUR',
      balance: 298750,
      projectedBalance: null,
      hasStartingBalance: false,
    },
    upcoming: [],
    transactions: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    showMore: fn(),
  },
});

export const WithTransactions = meta.story({
  args: {
    account: {
      id: '1',
      name: 'Wallet',
      currency: 'EUR',
      balance: 298750,
      projectedBalance: null,
      hasStartingBalance: true,
    },
    transactions: [
      {
        id: 'c',
        type: 'ordinary',
        date: '2026-12-02',
        amount: 300000,
        title: 'Salary',
        payee: { id: 'p-employer', name: 'Employer' },
        otherAccount: null,
        recurringTransactionId: null,
      },
      {
        id: 'b',
        type: 'ordinary',
        date: '2026-12-01',
        amount: -11250,
        title: 'Groceries',
        payee: null,
        otherAccount: null,
        recurringTransactionId: null,
      },
      {
        id: 'a',
        type: 'opening',
        date: '2026-12-01',
        amount: 10000,
        title: null,
        payee: null,
        otherAccount: null,
        recurringTransactionId: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Wallet' })).toBeVisible();
    await expect(canvas.getByRole('definition')).toHaveTextContent(
      /^€\s2,987\.50$/,
    );
    const [, ...rows] = canvas.getAllByRole('row');
    await expect(
      rows.map((row) =>
        [...row.children].map((cell) =>
          cell.textContent?.trim().replace(/\s+/g, ' '),
        ),
      ),
    ).toEqual([
      ['02.12.2026', expect.stringMatching(/^Salary ?Employer$/), '€ 3,000.00'],
      [
        '01.12.2026',
        expect.stringMatching(/^Groceries ?Unknown payee$/),
        '-€ 112.50',
      ],
      ['01.12.2026', 'Starting balance', '€ 100.00'],
    ]);
    await expect(canvas.getByRole('link', { name: 'Salary' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/transactions\/c\/edit$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Starting balance' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/starting-balance\/edit$/),
    );
    await expect(
      canvas.queryByRole('link', { name: 'Add a starting balance' }),
    ).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Record a transaction' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/transactions\/new$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Edit Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/1\/edit$/));
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

export const UnknownPayeeInGerman = meta.story({
  decorators: [providers('de')],
  args: WithTransactions.composed.args,
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Unbekannter Zahlungspartner')).toBeVisible();
    await expect(canvas.queryByText('Unknown payee')).toBeNull();
  },
});

/** The payee is a link of its own, next to the one to the transaction. */
export const LinksToPayees = meta.story({
  args: {
    upcoming: [
      {
        id: 'r',
        type: 'ordinary',
        date: '2027-01-01',
        amount: -90000,
        title: 'Rent',
        payee: { id: 'p-landlady', name: 'Landlady' },
        otherAccount: null,
        recurringTransactionId: null,
      },
    ],
    transactions: WithTransactions.composed.args.transactions,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Landlady' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/p-landlady$/));
    const employer = canvas.getByRole('link', { name: 'Employer' });
    await expect(employer).toHaveAttribute(
      'href',
      expect.stringMatching(/\/payees\/p-employer$/),
    );
    await expect(canvas.getByText('Unknown payee')).toBeVisible();
    await expect(
      canvas.queryByRole('link', { name: /Unknown payee/ }),
    ).toBeNull();

    canvas.getByRole('link', { name: 'Salary' }).focus();
    await userEvent.tab();
    await expect(employer).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Groceries' })).toHaveFocus();
  },
});

const rent: TransactionView = {
  id: 'r',
  type: 'ordinary',
  date: '2027-01-01',
  amount: -298750,
  title: 'Rent',
  payee: null,
  otherAccount: null,
  recurringTransactionId: null,
};

/** They come first, and the projected balance counts them. It is shown even if it is 0. */
export const WithUpcoming = meta.story({
  args: {
    account: {
      id: '1',
      name: 'Wallet',
      currency: 'EUR',
      balance: 298750,
      projectedBalance: 0,
      hasStartingBalance: false,
    },
    upcoming: [rent],
    transactions: [
      { ...rent, id: 's', date: '2026-12-01', amount: 298750, title: 'Salary' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole('term').map((term) => term.textContent),
    ).toEqual(['Balance', 'Projected balance']);
    const [balance, projected] = canvas.getAllByRole('definition');
    await expect(balance).toHaveTextContent(/^€\s2,987\.50$/);
    await expect(projected).toHaveTextContent(/^€\s0\.00$/);

    await expect(
      canvas.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['Upcoming transactions', 'Transactions']);
    const upcoming = within(
      canvas.getByRole('table', { name: 'Upcoming transactions' }),
    );
    await expect(
      upcoming.getByRole('row', {
        name: /^01\.01\.2027 Rent ?Unknown payee -€\s2,987\.50$/,
      }),
    ).toBeVisible();
    await expect(upcoming.queryByText('Salary')).toBeNull();
    await expect(upcoming.getByRole('link', { name: 'Rent' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/transactions\/r\/edit$/),
    );
    const others = within(canvas.getByRole('table', { name: 'Transactions' }));
    await expect(others.getByText('Salary')).toBeVisible();
  },
});

/** The mark is a word of its own, which stays readable next to long texts. */
export const FromRecurringTransaction = meta.story({
  decorators: [inPhoneWidth],
  args: {
    upcoming: [{ ...rent, otherAccount: null, recurringTransactionId: 'x' }],
    transactions: [
      {
        ...rent,
        id: 's',
        date: '2026-12-01',
        title: 'A title that is far too long for a phone',
        payee: { id: 'p-landlord', name: 'Landlord' },
        otherAccount: null,
        recurringTransactionId: 'x',
      },
      { ...rent, id: 't', date: '2026-12-01', title: 'By hand' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('rowheader')
        .map((header) => header.textContent?.trim().replace(/\s+/g, ' ')),
    ).toEqual([
      expect.stringMatching(/^Rent ?Unknown payee ?Recurring$/),
      expect.stringMatching(/^A title .* phone ?Landlord ?Recurring$/),
      expect.stringMatching(/^By hand ?Unknown payee$/),
    ]);
    for (const mark of canvas.getAllByText('Recurring')) {
      await expect(mark).toBeVisible();
      await expect(isCutOff(mark)).toBe(false);
      const row = mark.closest('th')?.getBoundingClientRect();
      const { right, bottom } = mark.getBoundingClientRect();
      await expect(right).toBeLessThanOrEqual(row?.right ?? 0);
      await expect(bottom).toBeLessThanOrEqual(row?.bottom ?? 0);
    }
  },
});

export const OnlyUpcoming = meta.story({
  args: { upcoming: [rent] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('table')).toHaveLength(1);
    await expect(canvas.queryByText(/any transactions yet/)).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Record a transaction' }),
    ).toBeVisible();
  },
});

export const Empty = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("This Account doesn't have any transactions yet."),
    ).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Record the first transaction' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/transactions\/new$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Add a starting balance' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/starting-balance\/new$/),
    );
  },
});

/** In the width of a small phone. The payee is cut off before the title is, and the amount never. */
export const LongTexts = meta.story({
  decorators: [inPhoneWidth],
  args: {
    transactions: [
      {
        id: 'b',
        type: 'ordinary',
        date: '2026-12-02',
        amount: -1250,
        title: 'Groceries',
        payee: {
          id: 'p-long',
          name: 'The corner shop with the very long name '.repeat(2).trim(),
        },
        otherAccount: null,
        recurringTransactionId: null,
      },
      {
        id: 'a',
        type: 'ordinary',
        date: '2026-12-01',
        amount: -123456,
        title: 'A title that is far too long for a phone '.repeat(2).trim(),
        payee: { id: 'p-corner-shop', name: 'Corner shop' },
        otherAccount: null,
        recurringTransactionId: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(isCutOff(canvas.getByText('Groceries'))).toBe(false);
    await expect(isCutOff(canvas.getByText(/^The corner shop/))).toBe(true);
    await expect(isCutOff(canvas.getByText(/^A title/))).toBe(true);
    await expect(isCutOff(canvas.getByRole('table'))).toBe(false);
    const table = canvas.getByRole('table').getBoundingClientRect();
    await expect(table.width).toBeLessThanOrEqual(320);

    // The title leaves this payee no room, but the focus must be visible.
    canvas.getByRole('link', { name: /^A title/ }).focus();
    await userEvent.tab();
    const payee = canvas.getByRole('link', { name: 'Corner shop' });
    await expect(payee).toHaveFocus();
    const row = payee.closest('th')?.getBoundingClientRect();
    const { width, right } = payee.getBoundingClientRect();
    await expect(width).toBeGreaterThanOrEqual(48);
    await expect(right).toBeLessThanOrEqual(row?.right ?? 0);
  },
});

/** Each section loads its next part on its own. */
export const WithMore = meta.story({
  args: {
    upcoming: [rent],
    moreUpcoming: 'available',
    transactions: [{ ...rent, id: 's', date: '2026-12-01', title: 'Salary' }],
    moreTransactions: 'available',
  },
  play: async ({ canvas, args }) => {
    const upcoming = within(
      canvas.getByRole('group', { name: 'Upcoming transactions' }),
    );
    const others = within(canvas.getByRole('group', { name: 'Transactions' }));

    await userEvent.click(others.getByRole('button', { name: 'Show more' }));
    await expect(args.showMore).toHaveBeenLastCalledWith('transactions');
    await userEvent.click(upcoming.getByRole('button', { name: 'Show more' }));
    await expect(args.showMore).toHaveBeenLastCalledWith('upcoming');
  },
});

export const LoadingMore = meta.story({
  args: {
    transactions: [{ ...rent, id: 's', date: '2026-12-01', title: 'Salary' }],
    moreTransactions: 'loading',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading…');
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.getByText('Salary')).toBeVisible();
  },
});

/** Everything loaded so far stays, and the User can try again. */
export const MoreFailed = meta.story({
  args: {
    transactions: [{ ...rent, id: 's', date: '2026-12-01', title: 'Salary' }],
    moreTransactions: 'failed',
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "More transactions couldn't be loaded. Check your connection and try again.",
    );
    await expect(canvas.getByText('Salary')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.showMore).toHaveBeenCalledWith('transactions');
  },
});

export const AllShown = meta.story({
  args: {
    upcoming: [rent],
    transactions: [{ ...rent, id: 's', date: '2026-12-01', title: 'Salary' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

/** Both sides of a transfer are marked, whichever of them the recurring transaction created. */
export const TransfersFromRecurringTransactions = meta.story({
  args: {
    transactions: [
      {
        id: 'b',
        type: 'ordinary',
        date: '2026-12-02',
        amount: -20000,
        title: 'Savings plan',
        payee: null,
        otherAccount: { id: '2', name: 'Savings' },
        recurringTransactionId: 'x',
      },
      {
        id: 'a',
        type: 'ordinary',
        date: '2026-12-01',
        amount: 5000,
        title: 'Pocket money',
        payee: null,
        otherAccount: { id: '3', name: 'Checking' },
        recurringTransactionId: 'y',
      },
    ],
  },
  play: async ({ canvas }) => {
    const [, to, from] = canvas.getAllByRole('row');
    await expect(within(to).getByText('Recurring')).toBeVisible();
    await expect(
      within(to).getByRole('link', { name: 'Savings' }),
    ).toBeVisible();
    await expect(within(from).getByText('Recurring')).toBeVisible();
    await expect(
      within(from).getByRole('link', { name: 'Checking' }),
    ).toBeVisible();
  },
});

/** Instead of a payee, a transfer shows where the money goes or comes from, which leads to that Account. */
export const Transfers = meta.story({
  args: {
    transactions: [
      {
        id: 'b',
        type: 'ordinary',
        date: '2026-12-02',
        amount: -20000,
        title: 'Savings plan',
        payee: null,
        otherAccount: { id: '2', name: 'Savings' },
        recurringTransactionId: null,
      },
      {
        id: 'a',
        type: 'ordinary',
        date: '2026-12-01',
        amount: 5000,
        title: 'Cash',
        payee: null,
        otherAccount: { id: '3', name: 'Checking' },
        recurringTransactionId: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    const [, to, from] = canvas.getAllByRole('row');
    await expect(to.textContent?.replace(/\s+/g, ' ')).toContain('→ Savings');
    await expect(from.textContent?.replace(/\s+/g, ' ')).toContain(
      '← Checking',
    );
    await expect(canvas.queryByText('Unknown payee')).toBeNull();
    await expect(canvas.queryByText('Recurring')).toBeNull();
    await expect(within(to).getByRole('img', { name: 'To' })).toBeVisible();
    await expect(within(from).getByRole('img', { name: 'From' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/2$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Savings plan' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1\/transactions\/b\/edit$/),
    );
  },
});
