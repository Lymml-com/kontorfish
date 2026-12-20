import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { AccountList } from './account-list';

const meta = preview.meta({
  title: 'Accounts/AccountList',
  component: AccountList,
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
  args: { status: 'loaded', accounts: [], retry: fn() },
});

export const EveryType = meta.story({
  args: {
    accounts: [
      { id: '1', name: 'Main', type: 'checking' },
      { id: '2', name: 'Rainy day', type: 'savings' },
      { id: '3', name: 'Visa', type: 'creditCard' },
      { id: '4', name: 'Wallet', type: 'cash' },
      { id: '5', name: 'PayPal', type: 'other' },
    ],
  },
  play: async ({ canvas }) => {
    const [, ...rows] = canvas.getAllByRole('row');
    await expect(
      rows.map((row) =>
        [...row.children].map((cell) => cell.textContent?.trim()),
      ),
    ).toEqual([
      ['Main', 'Checking'],
      ['Rainy day', 'Savings'],
      ['Visa', 'Credit card'],
      ['Wallet', 'Cash'],
      ['PayPal', 'Other'],
    ]);
    await expect(canvas.getByRole('link', { name: 'Visa' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/3\/edit$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Create an Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
  },
});

export const Empty = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("You don't have any Accounts yet."),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/new$/));
  },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
    await expect(canvas.queryByText(/any Accounts yet/)).toBeNull();
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Accounts couldn't be loaded.",
    );
    await expect(canvas.queryByText(/any Accounts yet/)).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
