import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getListPayeesWithMentionsMockHandler,
  getListPayeesWithMentionsMockHandler404,
} from '@kontorfish/payees/api-client/mocks';
import {
  Payee,
  PayeesStore,
  UnknownPayee,
} from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import {
  DATE_FORMAT,
  MONEY_FORMAT,
  PeriodDays,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, fn } from 'storybook/test';
import { PayeesPage } from './payees-page';

const payees: Payee[] = [
  {
    id: '2',
    name: 'Gym',
    totals: [],
    countedTransactions: 0,
    transactionCount: 0,
    recurringTransactionCount: 1,
    version: 2,
  },
  {
    id: '1',
    name: 'Rewe',
    totals: [{ currency: 'EUR', expenses: 123_456, income: 2_000 }],
    countedTransactions: 2,
    transactionCount: 3,
    recurringTransactionCount: 0,
    version: 1,
  },
];

/** Stands in for PayeesStore, so the page renders a fixed list without calling the API. */
function fakePayeesStore(status: 'loaded' | 'failed', list: Payee[]) {
  return {
    status: signal(status).asReadonly(),
    payees: signal(list).asReadonly(),
    unknownPayee: signal<UnknownPayee | null>(null).asReadonly(),
    days: signal<PeriodDays>({
      from: '2026-01-01',
      to: '2026-12-31',
    }).asReadonly(),
    load: fn(),
    unload: fn(),
  };
}

const withFakeStore = (store: ReturnType<typeof fakePayeesStore>) =>
  moduleMetadata({ providers: [{ provide: PayeesStore, useValue: store }] });

const meta = preview.meta({
  title: 'Payees/PayeesPage',
  component: PayeesPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(() => 'en', sharedTranslations, payeesTranslations),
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
            queryParamMap: of(convertToParamMap({ period: 'previousYear' })),
          },
        },
      ],
    }),
  ],
});

const loadedStore = fakePayeesStore('loaded', payees);

export const Loaded = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas }) => {
    await expect(loadedStore.load).toHaveBeenCalledOnce();
    await expect(
      canvas.getAllByRole('link').map((link) => link.textContent?.trim()),
    ).toEqual(expect.arrayContaining(['Gym', 'Rewe']));
    await expect(
      canvas.getByRole('combobox', { name: 'Period' }),
    ).toHaveDisplayValue('Previous year');
    await expect(canvas.getByText(/2026-01-01.*2026-12-31/)).toBeVisible();
  },
});

const failedStore = fakePayeesStore('failed', []);

export const TryAgain = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(failedStore.load).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.load).toHaveBeenCalledTimes(2);
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RecoversFromApiFailure = meta.story({
  decorators: [
    applicationConfig({ providers: [provideApi()] }),
    moduleMetadata({ providers: [PayeesStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(getListPayeesWithMentionsMockHandler404());
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your payees couldn't be loaded.",
    );

    msw.use(
      getListPayeesWithMentionsMockHandler({
        payees: [...payees].reverse(),
        unknownPayee: {
          totals: [{ currency: 'EUR', expenses: 200_000, income: 0 }],
          countedTransactions: 4,
        },
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await canvas.findByRole('table');
    await expect(
      canvas.getAllByRole('row').map((row) => row.textContent?.trim()),
    ).toEqual([
      expect.stringMatching(/^Name/),
      expect.stringMatching(
        /^Unknown payee\s*2\.000,00\sEUR\s*0,00\sEUR\s*-2\.000,00\sEUR\s*4$/,
      ),
      expect.stringMatching(
        /^Rewe\s*1\.234,56\sEUR\s*20,00\sEUR\s*-1\.214,56\sEUR\s*2$/,
      ),
      expect.stringMatching(/^Gym\s*0$/),
    ]);
  },
});
