import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { AccountUnavailable } from './account-unavailable';

const meta = preview.meta({
  title: 'Transactions/AccountUnavailable',
  component: AccountUnavailable,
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
  args: { retry: fn() },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const Missing = meta.story({
  args: { status: 'missing' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Account not found' }),
    ).toBeVisible();
    await expect(canvas.getByText("This Account doesn't exist.")).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Account couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
