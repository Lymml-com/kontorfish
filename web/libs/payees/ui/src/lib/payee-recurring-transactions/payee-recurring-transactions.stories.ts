import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import {
  PayeeRecurringTransactions,
  PayeeRecurringTransactionView,
} from './payee-recurring-transactions';

const membership: PayeeRecurringTransactionView = {
  id: '1',
  account: { name: 'Checking', currency: 'EUR' },
  amount: -3000,
  title: 'Membership',
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  endDate: null,
  isEnded: false,
};

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideRouter([]),
      provideTranslations(() => language, sharedTranslations),
    ],
  });

const meta = preview.meta({
  title: 'Payees/PayeeRecurringTransactions',
  component: PayeeRecurringTransactions,
  decorators: [translatedInto('en')],
  args: {
    recurringTransactions: [
      membership,
      {
        ...membership,
        id: '2',
        title: 'Sauna',
        account: { name: 'Wallet', currency: 'JPY' },
        amount: 500,
        intervalCount: 2,
        intervalUnit: 'weeks',
        endDate: '2026-12-31',
        isEnded: true,
      },
    ],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
  },
});

/** Each cell of the table, row by row. */
const cells = (table: HTMLElement) =>
  [...table.querySelectorAll('tr')].map((row) =>
    [...row.children].map((cell) =>
      cell.textContent?.trim().replace(/\s+/g, ' '),
    ),
  );

export const ActiveAndEnded = meta.story({
  play: async ({ canvas }) => {
    await expect(
      cells(canvas.getByRole('table', { name: 'Recurring transactions' })),
    ).toEqual([
      ['Title', 'Amount', 'Account', 'Interval', 'Next date', 'End date'],
      ['Membership', '-€ 30.00', 'Checking', 'Every month', '31.01.2027', ''],
      ['Sauna', '¥ 500', 'Wallet', 'Every 2 weeks', 'Ended', '31.12.2026'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Membership' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/1\/edit$/),
    );
    await expect(canvas.getByRole('link', { name: 'Sauna' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/2\/edit$/),
    );
  },
});

export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Wiederkehrende Transaktionen' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('cell', { name: 'Jeden Monat' }),
    ).toBeVisible();
    await expect(canvas.getByRole('cell', { name: 'Beendet' })).toBeVisible();
  },
});

/** The section is left out. */
export const None = meta.story({
  args: { recurringTransactions: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
});

/** A phone: only the table scrolls, not the page. */
export const Narrow = meta.story({
  args: {
    recurringTransactions: [
      {
        ...membership,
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
