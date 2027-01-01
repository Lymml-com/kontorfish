import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetPayeeOverviewMockHandler,
  getGetPayeeOverviewMockHandler404,
  getGetUnknownPayeeOverviewMockHandler,
  getListMorePayeeTransactionsMockHandler,
  getListMoreUnknownPayeeTransactionsMockHandler,
} from '@kontorfish/payees/api-client/mocks';
import { PayeePageStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import {
  DATE_FORMAT,
  MONEY_FORMAT,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect } from 'storybook/test';
import { PayeePage } from './payee-page';

type Overview = Extract<
  Parameters<typeof getGetPayeeOverviewMockHandler>[0],
  { totals: unknown }
>;

const params = { payeeId: '1' };

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
const meta = preview.meta({
  title: 'Payees/PayeePage',
  component: PayeePage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(() => 'en', sharedTranslations, payeesTranslations),
        provideApi(),
        {
          provide: MONEY_FORMAT,
          useValue: {
            numbers: 'pointComma',
            currencyPosition: 'after',
            currencyDisplay: 'code',
          },
        },
        { provide: DATE_FORMAT, useValue: 'yearMonthDay' },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(params)),
            queryParamMap: of(convertToParamMap({ period: 'previousYear' })),
            snapshot: { params },
          },
        },
      ],
    }),
    moduleMetadata({ providers: [PayeePageStore] }),
  ],
});

const groceries = {
  id: 'g',
  date: '2026-12-01',
  amount: -123456,
  title: 'Groceries',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  recurringTransactionId: null,
};

const rewe = {
  id: '1',
  name: 'Rewe',
  totals: [{ currency: 'EUR', expenses: 123456, income: 2000 }],
  recurringTransactions: [
    {
      id: '5',
      account: { id: '7', name: 'Checking', currency: 'EUR' },
      amount: -3000,
      title: 'Delivery pass',
      intervalCount: 1,
      intervalUnit: 'months',
      nextDate: '2027-01-31',
      endDate: null,
      isEnded: false,
    },
  ],
  upcoming: [{ ...groceries, id: 'd', date: '2027-01-01', title: 'Delivery' }],
  moreUpcoming: null,
  transactions: [groceries],
  moreTransactions: 't1',
} satisfies Overview;

const loaded = getGetPayeeOverviewMockHandler(rewe);

/** In the formats of the User's Preferences. */
export const Loaded = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(loaded);
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Rewe' }),
    ).toBeVisible();
    await expect(canvas.getByText(/^-1\.214,56\sEUR$/)).toBeVisible();

    const field = canvas.getByRole('combobox', { name: 'Period' });
    await expect(field).toHaveDisplayValue('Previous year');
    await expect(
      field.compareDocumentPosition(canvas.getByText('Expenses')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const link = canvas.getByRole('link', { name: 'Delivery pass' });
    await expect(link.closest('tr')).toHaveTextContent(
      /-30,00\sEUR.*2027-01-31/,
    );
    await expect(
      canvas.getByText('Difference').compareDocumentPosition(link),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(
      canvas.getByRole('row', {
        name: /^2026-12-01 Groceries ?Wallet -1\.234,56\sEUR$/,
      }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Delivery' })).toBeVisible();
  },
});

export const ShowsMore = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      loaded,
      getListMorePayeeTransactionsMockHandler({
        transactions: [{ ...groceries, id: 'r', title: 'Refund' }],
        more: null,
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Show more' }),
    );

    await expect(
      await canvas.findByRole('link', { name: 'Refund' }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Groceries' })).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: 'Show more' }),
    ).toBeNull();
  },
});

/** What is upcoming or recurs is there nevertheless. */
export const NothingInPeriod = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      getGetPayeeOverviewMockHandler({
        ...rewe,
        totals: [],
        transactions: [],
        moreTransactions: null,
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        'There are no expenses or income with this payee in this period.',
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Show all time' }),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Delivery' })).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Delivery pass' }),
    ).toBeVisible();
  },
});

export const Missing = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(getGetPayeeOverviewMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Payee not found' }),
    ).toBeVisible();
  },
});

export const RecoversFromApiFailure = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      getGetPayeeOverviewMockHandler(() => {
        throw HttpResponse.json(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your payee couldn't be loaded.",
    );

    msw.use(loaded);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      await canvas.findByRole('heading', { name: 'Rewe' }),
    ).toBeVisible();
  },
});

/** Its address has no ID. */
const openUnknown = applicationConfig({
  providers: [
    {
      provide: ActivatedRoute,
      useValue: {
        paramMap: of(convertToParamMap({})),
        queryParamMap: of(convertToParamMap({ period: 'previousYear' })),
        snapshot: { params: {} },
      },
    },
  ],
});

const withoutPayee = {
  exists: true,
  totals: rewe.totals,
  recurringTransactions: rewe.recurringTransactions,
  upcoming: rewe.upcoming,
  moreUpcoming: null,
  transactions: rewe.transactions,
  moreTransactions: 't1',
};

/** Like a payee's page, but without the link for editing. */
export const UnknownPayee = meta.story({
  decorators: [openUnknown],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetUnknownPayeeOverviewMockHandler(withoutPayee),
      getListMoreUnknownPayeeTransactionsMockHandler({
        transactions: [{ ...groceries, id: 'r', title: 'Refund' }],
        more: null,
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole('link', { name: 'Groceries' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/transactions\/g$/));
    await expect(
      canvas.getByRole('heading', { name: 'Unknown payee' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('combobox', { name: 'Period' }),
    ).toHaveDisplayValue('Previous year');
    await expect(canvas.getByText(/^-1\.214,56\sEUR$/)).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Delivery' })).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Delivery pass' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Edit payee' })).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(
      await canvas.findByRole('link', { name: 'Refund' }),
    ).toBeVisible();
  },
});

export const NothingLacksPayee = meta.story({
  decorators: [openUnknown],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetUnknownPayeeOverviewMockHandler({
        exists: false,
        totals: [],
        recurringTransactions: [],
        upcoming: [],
        moreUpcoming: null,
        transactions: [],
        moreTransactions: null,
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        'All expenses and income have a payee, including the recurring ones.',
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(canvas.queryByRole('table')).toBeNull();
  },
});
