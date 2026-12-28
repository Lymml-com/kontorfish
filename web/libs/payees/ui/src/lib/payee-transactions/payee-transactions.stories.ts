import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import {
  Language,
  provideTranslations,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, within } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeTransactions, PayeeTransactionView } from './payee-transactions';

const translatedInto = (language: Language) =>
  applicationConfig({
    providers: [
      provideRouter([]),
      provideTranslations(
        () => language,
        sharedTranslations,
        payeesTranslations,
      ),
    ],
  });

const groceries: PayeeTransactionView = {
  id: 'g',
  date: '2026-12-01',
  amount: -123456,
  title: 'Groceries',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  recurringTransactionId: null,
};
const refund: PayeeTransactionView = {
  ...groceries,
  id: 'r',
  date: '2026-11-30',
  amount: 500,
  title: 'Refund',
  account: { id: '2', name: 'Travel', currency: 'JPY' },
};
const delivery: PayeeTransactionView = {
  ...groceries,
  id: 'd',
  date: '2027-01-01',
  amount: -999,
  title: 'Delivery',
  recurringTransactionId: 'x',
};

const meta = preview.meta({
  title: 'Payees/PayeeTransactions',
  component: PayeeTransactions,
  decorators: [translatedInto('en')],
  args: {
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

/** What each row shows, without the texts of the column headers. */
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('td, a, span')].map((text) =>
        text.textContent?.trim().replace(/\s+/g, ' '),
      ),
    );

/** Each with its Account, whose currency its amount is in. */
export const BothSections = meta.story({
  args: { upcoming: [delivery], transactions: [groceries, refund] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['Upcoming transactions', 'Transactions']);
    await expect(
      rowsOf(canvas.getByRole('table', { name: 'Upcoming transactions' })),
    ).toEqual([['01.01.2027', 'Delivery', 'Wallet', 'Recurring', '-€ 9.99']]);
    await expect(
      rowsOf(canvas.getByRole('table', { name: 'Transactions' })),
    ).toEqual([
      ['01.12.2026', 'Groceries', 'Wallet', '-€ 1,234.56'],
      ['30.11.2026', 'Refund', 'Travel', expect.stringMatching(/500$/)],
    ]);
    await expect(canvas.getByRole('link', { name: 'Refund' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/2\/transactions\/r\/edit$/),
    );
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

export const OnlyUpcoming = meta.story({
  args: { upcoming: [delivery] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Upcoming transactions' }),
    ).toBeVisible();
    await expect(canvas.getAllByRole('table')).toHaveLength(1);
  },
});

/** A payee that only recurring transactions name. */
export const Empty = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
});

export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  args: {
    upcoming: [delivery],
    transactions: [groceries],
    moreTransactions: 'available',
  },
  play: async ({ canvas }) => {
    const upcoming = canvas.getByRole('table', {
      name: 'Anstehende Transaktionen',
    });
    await expect(
      within(upcoming)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Datum', 'Titel', 'Betrag']);
    await expect(within(upcoming).getByText('Wiederkehrend')).toBeVisible();
    await expect(
      canvas.getByRole('table', { name: 'Transaktionen' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Mehr anzeigen' }),
    ).toBeVisible();
  },
});

/** Each section loads its next part on its own. */
export const WithMore = meta.story({
  args: {
    upcoming: [delivery],
    moreUpcoming: 'available',
    transactions: [groceries],
    moreTransactions: 'available',
  },
  play: async ({ canvas, args, userEvent }) => {
    const showMoreIn = (name: string) =>
      within(canvas.getByRole('group', { name })).getByRole('button', {
        name: 'Show more',
      });

    await userEvent.click(showMoreIn('Transactions'));
    await expect(args.showMore).toHaveBeenLastCalledWith('transactions');
    await userEvent.click(showMoreIn('Upcoming transactions'));
    await expect(args.showMore).toHaveBeenLastCalledWith('upcoming');
  },
});

export const LoadingMore = meta.story({
  args: { transactions: [groceries], moreTransactions: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading…');
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.getByText('Groceries')).toBeVisible();
  },
});

/** Everything loaded so far stays, and the User can try again. */
export const MoreFailed = meta.story({
  args: { transactions: [groceries], moreTransactions: 'failed' },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "More transactions couldn't be loaded. Check your connection and try again.",
    );
    await expect(canvas.getByText('Groceries')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.showMore).toHaveBeenCalledWith('transactions');
  },
});

/** A phone: long texts are cut off on lines of their own, so the Account and the amount stay visible. */
export const Narrow = meta.story({
  args: {
    transactions: [
      {
        ...groceries,
        title: 'A title that is far too long for a phone '.repeat(2).trim(),
        account: {
          id: '1',
          name: 'An Account with a very long name '.repeat(2).trim(),
          currency: 'EUR',
        },
        recurringTransactionId: 'x',
      },
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    canvasElement.style.width = '20rem';
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
    for (const text of [/^A title/, /^An Account/, 'Recurring']) {
      const { width } = canvas.getByText(text).getBoundingClientRect();
      await expect(width).toBeGreaterThan(40);
    }
  },
});
