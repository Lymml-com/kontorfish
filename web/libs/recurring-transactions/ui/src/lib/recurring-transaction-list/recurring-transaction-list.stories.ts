import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import {
  RecurringTransactionList,
  RecurringTransactionView,
} from './recurring-transaction-list';

const rent: RecurringTransactionView = {
  id: '1',
  account: { name: 'Checking', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: { id: 'p-landlord', name: 'Landlord' },
  otherAccount: null,
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  endDate: null,
  isEnded: false,
};

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionList',
  component: RecurringTransactionList,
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
    status: 'loaded',
    recurringTransactions: [rent],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    retry: fn(),
  },
});

/** Each cell of the table's body, row by row. */
const cells = (table: HTMLElement) =>
  [...table.querySelectorAll('tbody tr')].map((row) =>
    [...row.children].map((cell) =>
      cell.textContent?.trim().replace(/\s+/g, ' '),
    ),
  );

export const ActiveAndEnded = meta.story({
  args: {
    recurringTransactions: [
      rent,
      {
        ...rent,
        id: '2',
        amount: 5000,
        title: 'Pocket money',
        payee: null,
        intervalCount: 2,
        intervalUnit: 'weeks',
        nextDate: '2027-02-01',
        endDate: '2027-12-31',
      },
      {
        ...rent,
        id: '3',
        title: 'Gym',
        payee: null,
        intervalUnit: 'years',
        nextDate: '2027-03-01',
        endDate: '2026-12-31',
        isEnded: true,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(cells(canvas.getByRole('table'))).toEqual([
      [
        'Rent Landlord',
        '-€ 1,200.00',
        'Checking',
        'Every month',
        '31.01.2027',
        '',
      ],
      [
        'Pocket money',
        '€ 50.00',
        'Checking',
        'Every 2 weeks',
        '01.02.2027',
        '31.12.2027',
      ],
      ['Gym', '-€ 1,200.00', 'Checking', 'Every year', 'Ended', '31.12.2026'],
    ]);
    await expect(canvas.getByRole('link', { name: 'Gym' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/3\/edit$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Set up a recurring transaction' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/new$/),
    );
  },
});

/** Instead of a payee, a transfer shows where the money goes or comes from, which leads to that Account. */
export const Transfers = meta.story({
  args: {
    recurringTransactions: [
      {
        ...rent,
        title: 'Savings plan',
        payee: null,
        otherAccount: { id: '7', name: 'Savings' },
      },
      {
        ...rent,
        id: '2',
        amount: 5000,
        title: 'Pocket money',
        payee: null,
        otherAccount: { id: '8', name: 'Wallet' },
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      cells(canvas.getByRole('table')).map(([what, , account]) => [
        what,
        account,
      ]),
    ).toEqual([
      ['Savings plan → Savings', 'Checking'],
      ['Pocket money ← Wallet', 'Checking'],
    ]);
    await expect(canvas.getByRole('img', { name: 'To' })).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'From' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/7$/),
    );
  },
});

/** A phone: only the table scrolls, not the page. */
export const Narrow = meta.story({
  args: {
    recurringTransactions: [
      {
        ...rent,
        title: 'Donaudampfschifffahrtsgesellschaft'.repeat(2),
        account: { name: 'Haushaltsgemeinschaftskonto', currency: 'EUR' },
      },
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    canvasElement.style.width = '20rem';
    const scroller = canvas.getByRole('group', {
      name: 'Recurring transactions',
    });
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
  },
});

export const Empty = meta.story({
  args: { recurringTransactions: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^You don't have any recurring transactions yet\./),
    ).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Set up the first one' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/new$/),
    );
  },
});

export const Loading = meta.story({
  args: { status: 'loading', recurringTransactions: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const Failed = meta.story({
  args: { status: 'failed', recurringTransactions: [] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transactions couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
