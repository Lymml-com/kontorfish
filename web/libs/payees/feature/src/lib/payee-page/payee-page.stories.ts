import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetPayeeOverviewMockHandler,
  getGetPayeeOverviewMockHandler404,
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
            snapshot: { params },
          },
        },
      ],
    }),
    moduleMetadata({ providers: [PayeePageStore] }),
  ],
});

const loaded = getGetPayeeOverviewMockHandler({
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
});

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

    const link = canvas.getByRole('link', { name: 'Delivery pass' });
    await expect(link.closest('tr')).toHaveTextContent(
      /-30,00\sEUR.*2027-01-31/,
    );
    await expect(
      canvas.getByText('Difference').compareDocumentPosition(link),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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
