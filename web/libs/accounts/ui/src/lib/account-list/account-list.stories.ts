import preview from '#storybook/preview';
import { inject, InjectionToken } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  Language,
  provideTranslations,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import {
  applicationConfig,
  componentWrapperDecorator,
} from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { accountsTranslations } from '../translations/accounts.translations';
import { AccountList } from './account-list';

/** English, unless a story provides another language. */
const STORY_LANGUAGE = new InjectionToken<Language>('STORY_LANGUAGE');

const meta = preview.meta({
  title: 'Accounts/AccountList',
  component: AccountList,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => inject(STORY_LANGUAGE, { optional: true }) ?? 'en',
          sharedTranslations,
          accountsTranslations,
        ),
      ],
    }),
  ],
  args: {
    status: 'loaded',
    accounts: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    retry: fn(),
  },
});

export const EveryType = meta.story({
  args: {
    accounts: [
      {
        id: '1',
        name: 'Main',
        type: 'checking',
        currency: 'EUR',
        balance: 123456,
        projectedBalance: null,
      },
      {
        id: '2',
        name: 'Rainy day',
        type: 'savings',
        currency: 'EUR',
        balance: 1000000,
        projectedBalance: null,
      },
      {
        id: '3',
        name: 'Visa',
        type: 'creditCard',
        currency: 'EUR',
        balance: -50005,
        projectedBalance: null,
      },
      {
        id: '4',
        name: 'Wallet',
        type: 'cash',
        currency: 'EUR',
        balance: 0,
        projectedBalance: null,
      },
      {
        id: '5',
        name: 'PayPal',
        type: 'other',
        currency: 'EUR',
        balance: 99,
        projectedBalance: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    const [, ...rows] = canvas.getAllByRole('row');
    await expect(
      rows.map((row) =>
        [...row.children].map((cell) =>
          cell.textContent?.trim().replace(/\s/g, ' '),
        ),
      ),
    ).toEqual([
      ['Main', 'Checking', '€ 1,234.56'],
      ['Rainy day', 'Savings', '€ 10,000.00'],
      ['Visa', 'Credit card', '-€ 500.05'],
      ['Wallet', 'Cash', '€ 0.00'],
      ['PayPal', 'Other', '€ 0.99'],
      ['Total', '€ 10,735.50'],
    ]);
    await expect(canvas.getByRole('link', { name: 'Visa' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/3$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Create an Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
    await expect(
      canvas.getByRole('link', { name: 'Record a transaction' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/transactions\/new$/));
    await expect(
      canvas.getByRole('link', { name: 'Recurring transactions' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions$/),
    );
    await expect(canvas.getByRole('link', { name: 'Payees' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/payees$/),
    );
  },
});

/** The column for projected balances has no amount where nothing is upcoming, and the total counts the balance there. */
export const WithUpcoming = meta.story({
  args: {
    accounts: [
      {
        id: '1',
        name: 'Main',
        type: 'checking',
        currency: 'EUR',
        balance: 100000,
        projectedBalance: 0,
      },
      {
        id: '2',
        name: 'Wallet',
        type: 'cash',
        currency: 'EUR',
        balance: 2500,
        projectedBalance: null,
      },
      {
        id: '3',
        name: 'Yen',
        type: 'cash',
        currency: 'JPY',
        balance: 5000,
        projectedBalance: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('row')
        .map((row) =>
          [...row.children].map((cell) =>
            cell.textContent?.trim().replace(/\s/g, ' '),
          ),
        ),
    ).toEqual([
      ['Name', 'Type', 'Balance', 'Projected balance'],
      ['Main', 'Checking', '€ 1,000.00', '€ 0.00'],
      ['Wallet', 'Cash', '€ 25.00', ''],
      ['Yen', 'Cash', '¥ 5,000', ''],
      ['Total', '€ 1,025.00', '€ 25.00'],
      ['Total', '¥ 5,000', ''],
    ]);
  },
});

export const SeveralCurrencies = meta.story({
  args: {
    format: {
      numbers: 'pointComma',
      currencyPosition: 'after',
      currencyDisplay: 'symbol',
    },
    accounts: [
      {
        id: '1',
        name: 'A',
        type: 'cash',
        currency: 'EUR',
        balance: -123456,
        projectedBalance: null,
      },
      {
        id: '2',
        name: 'B',
        type: 'cash',
        currency: 'JPY',
        balance: 5000,
        projectedBalance: null,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('row', { name: /^Total -1\.234,56\s€$/ }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('row', { name: /^Total 5\.000\s¥$/ }),
    ).toBeVisible();
  },
});

export const Empty = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("You don't have any Accounts yet."),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
    // Without an Account, there is nothing to record a transaction in.
    await expect(
      canvas.queryByRole('link', { name: 'Record a transaction' }),
    ).toBeNull();
  },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
    await expect(canvas.queryByText(/any Accounts yet/)).toBeNull();
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Accounts couldn't be loaded.",
    );
    await expect(canvas.queryByText(/any Accounts yet/)).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

/** A phone 375 pixels wide, less the page's margins. */
const onAPhone = componentWrapperDecorator(
  (story) => `<div style="width: 359px">${story}</div>`,
);

const upcomingOnAPhone = [
  {
    id: '1',
    name: 'Haushalt',
    type: 'checking',
    currency: 'EUR',
    balance: 12345,
    projectedBalance: -2345,
  },
  {
    id: '2',
    name: 'Urlaub',
    type: 'savings',
    currency: 'EUR',
    balance: 250000,
    projectedBalance: null,
  },
] as const;

/** Whether every Account's name fits on one line. */
function namesOnOneLine(canvasElement: HTMLElement): boolean[] {
  return [...canvasElement.querySelectorAll('tbody th a')].map(
    (name) => name.getClientRects().length === 1,
  );
}

/** The long German name of the projected balance must not squeeze the Accounts' names. */
export const UpcomingOnAGermanPhone = meta.story({
  decorators: [
    onAPhone,
    applicationConfig({
      providers: [{ provide: STORY_LANGUAGE, useValue: 'de' }],
    }),
  ],
  args: {
    format: {
      numbers: 'pointComma',
      currencyPosition: 'after',
      currencyDisplay: 'symbol',
    },
    accounts: [...upcomingOnAPhone],
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole('columnheader', {
        // It may break at its soft hyphens.
        name: (name) =>
          name.replace(/\u00ad/g, '') === 'Voraussichtlicher Kontostand',
      }),
    ).toBeVisible();
    await expect(namesOnOneLine(canvasElement)).toEqual([true, true]);
  },
});

export const UpcomingOnAnEnglishPhone = meta.story({
  decorators: [onAPhone],
  args: {
    accounts: upcomingOnAPhone.map((account, index) => ({
      ...account,
      name: ['Main', 'Cash'][index],
    })),
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole('columnheader', { name: 'Projected balance' }),
    ).toBeVisible();
    await expect(namesOnOneLine(canvasElement)).toEqual([true, true]);
  },
});
