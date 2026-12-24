import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import { RecurringTransactionUnavailable } from './recurring-transaction-unavailable';

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionUnavailable',
  component: RecurringTransactionUnavailable,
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
  args: { retry: fn() },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit recurring transaction' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const Missing = meta.story({
  args: { status: 'missing' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Recurring transaction not found' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your recurring transactions' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions$/),
    );
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transaction couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
