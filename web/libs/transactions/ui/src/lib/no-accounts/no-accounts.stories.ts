import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { NoAccounts } from './no-accounts';

const meta = preview.meta({
  title: 'Transactions/NoAccounts',
  component: NoAccounts,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    }),
  ],
});

export const LeadsToCreatingOne = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('To record a transaction, you need an Account first.'),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
  },
});
