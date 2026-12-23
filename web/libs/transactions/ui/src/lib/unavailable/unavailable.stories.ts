import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { Unavailable } from './unavailable';

const meta = preview.meta({
  title: 'Transactions/Unavailable',
  component: Unavailable,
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

export const AccountLoading = meta.story({
  args: { item: 'account', status: 'loading' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Account' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const AccountMissing = meta.story({
  args: { item: 'account', status: 'missing' },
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

export const AccountFailed = meta.story({
  args: { item: 'account', status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Account couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

export const TransactionLoading = meta.story({
  args: { item: 'transaction', status: 'loading' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit transaction' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const TransactionMissing = meta.story({
  args: { item: 'transaction', status: 'missing' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Transaction not found' }),
    ).toBeVisible();
    await expect(
      canvas.getByText("This transaction doesn't exist."),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

export const TransactionFailed = meta.story({
  args: { item: 'transaction', status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your transaction couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

export const StartingBalanceLoading = meta.story({
  args: { item: 'startingBalance', status: 'loading' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Correct the starting balance' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

/** Also if the Account doesn't exist or the User can't reach it. */
export const StartingBalanceMissing = meta.story({
  args: { item: 'startingBalance', status: 'missing' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Starting balance not found' }),
    ).toBeVisible();
    await expect(
      canvas.getByText('This Account has no starting balance.'),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

export const StartingBalanceFailed = meta.story({
  args: { item: 'startingBalance', status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The starting balance couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
