import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import { NoAccounts } from './no-accounts';

const meta = preview.meta({
  title: 'RecurringTransactions/NoAccounts',
  component: NoAccounts,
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
});

export const LeadsToCreatingOne = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'To set up a recurring transaction, you need an Account first.',
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
  },
});
