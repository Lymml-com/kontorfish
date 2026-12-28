import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  DATE_FORMAT,
  FORMAT_LANGUAGE,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  getListMoreTransactionsMockHandler,
  getListTransactionsMockHandler,
  getListTransactionsMockHandler404,
} from '@kontorfish/transactions/api-client/mocks';
import { AccountPageStore } from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect } from 'storybook/test';
import { AccountPage } from './account-page';

const params = { accountId: '1' };

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
const meta = preview.meta({
  title: 'Transactions/AccountPage',
  component: AccountPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
        provideApi(),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
        { provide: DATE_FORMAT, useValue: 'yearMonthDay' },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(params)),
            snapshot: { params },
          },
        },
      ],
    }),
    moduleMetadata({ providers: [AccountPageStore] }),
  ],
});

const loaded = getListTransactionsMockHandler({
  account: {
    id: '1',
    name: 'Wallet',
    currency: 'EUR',
    balance: -350,
    projectedBalance: -120350,
    hasStartingBalance: true,
  },
  upcoming: [
    {
      id: 'r',
      type: 'ordinary',
      date: '2027-01-01',
      amount: -120000,
      title: 'Rent',
      payee: null,
      otherAccount: null,
      recurringTransactionId: 'x',
    },
  ],
  transactions: [
    {
      id: 'a',
      type: 'ordinary',
      date: '2026-12-31',
      amount: -350,
      title: 'Coffee',
      payee: { id: 'p-corner-shop', name: 'Corner shop' },
      otherAccount: null,
      recurringTransactionId: null,
    },
  ],
  moreUpcoming: null,
  moreTransactions: null,
});

export const Loaded = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(loaded);
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('row', {
        name: /^2026-12-31 Coffee ?Corner shop -€\s3\.50$/,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('row', {
        name: /^2027-01-01 Rent ?Unknown payee ?Recurring -€\s1,200\.00$/,
      }),
    ).toBeVisible();
    await expect(canvas.getByText(/^-€\s1,203\.50$/)).toBeVisible();
  },
});

export const Missing = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(getListTransactionsMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Account not found' }),
    ).toBeVisible();
  },
});

export const RecoversFromApiFailure = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      getListTransactionsMockHandler(() => {
        throw HttpResponse.json(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your Account couldn't be loaded.",
    );

    msw.use(loaded);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      await canvas.findByRole('heading', { name: 'Wallet' }),
    ).toBeVisible();
  },
});

const withMore = getListTransactionsMockHandler({
  account: {
    id: '1',
    name: 'Wallet',
    currency: 'EUR',
    balance: -700,
    projectedBalance: null,
    hasStartingBalance: true,
  },
  upcoming: [],
  moreUpcoming: null,
  transactions: [
    {
      id: 'a',
      type: 'ordinary',
      date: '2026-12-31',
      amount: -350,
      title: 'Coffee',
      payee: null,
      otherAccount: null,
      recurringTransactionId: null,
    },
  ],
  moreTransactions: 'next',
});
const nextPart = getListMoreTransactionsMockHandler(({ request }) => {
  if (new URL(request.url).searchParams.get('after') !== 'next') {
    throw HttpResponse.json(null, { status: 400 });
  }
  return {
    transactions: [
      {
        id: 'b',
        type: 'ordinary',
        date: '2026-12-30',
        amount: -350,
        title: 'Tea',
        payee: { id: 'p-tea-house', name: 'Tea house' },
        otherAccount: null,
        recurringTransactionId: 'x',
      },
    ],
    more: null,
  };
});

/** "Show more" adds the next part below the first, and disappears after the last. */
export const ShowsMore = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(withMore, nextPart);
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show more' }),
    );

    await expect(
      await canvas.findByRole('row', {
        name: /^2026-12-30 Tea ?Tea house ?Recurring/,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Tea house' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/p-tea-house$/));
    const [, ...rows] = canvas.getAllByRole('row');
    await expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Coffee'),
      expect.stringContaining('Tea'),
    ]);
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).toBeNull();
  },
});

/** The transactions shown stay, and trying again loads the next part. */
export const ShowMoreFails = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      withMore,
      getListMoreTransactionsMockHandler(() => {
        throw HttpResponse.json(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, msw, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show more' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "More transactions couldn't be loaded.",
    );
    await expect(canvas.getByText('Coffee')).toBeVisible();

    msw.use(nextPart);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(await canvas.findByText('Tea')).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
});
