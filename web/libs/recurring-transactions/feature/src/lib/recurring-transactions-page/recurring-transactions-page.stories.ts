import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import {
  getListRecurringTransactionsMockHandler,
  getListRecurringTransactionsMockHandler404,
} from '@kontorfish/recurring-transactions/api-client/mocks';
import { RecurringTransactionListStore } from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import { FORMAT_LANGUAGE, provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import { RecurringTransactionsPage } from './recurring-transactions-page';

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionsPage',
  component: RecurringTransactionsPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideApi(),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
      ],
    }),
    moduleMetadata({ providers: [RecurringTransactionListStore] }),
  ],
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RecoversFromApiFailure = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(getListRecurringTransactionsMockHandler404());
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your recurring transactions couldn't be loaded.",
    );

    msw.use(
      getListRecurringTransactionsMockHandler({
        recurringTransactions: [
          {
            id: '1',
            account: { id: '1', name: 'Wallet', currency: 'EUR' },
            amount: -120000,
            title: 'Rent',
            payee: null,
            otherAccount: null,
            intervalCount: 3,
            intervalUnit: 'months',
            nextDate: '2027-01-31',
            endDate: null,
            isEnded: false,
          },
        ],
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      await canvas.findByRole('row', {
        name: /^Rent -€\s1,200\.00 Wallet Every 3 months 01\/31\/2027/,
      }),
    ).toBeVisible();
  },
});
