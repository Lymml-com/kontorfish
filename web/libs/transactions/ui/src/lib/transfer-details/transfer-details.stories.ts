import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { TransferDetails, TransferView } from './transfer-details';

const toSavings: TransferView = {
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  otherAccount: { id: '2', name: 'Savings' },
  amount: -20000,
  date: '2026-12-01',
  title: 'Savings plan',
  description: 'For the\nholidays',
};

const meta = preview.meta({
  title: 'Transactions/TransferDetails',
  component: TransferDetails,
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
  args: {
    transfer: toSavings,
    errors: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    saving: false,
    returnTo: '/accounts/1',
    deleted: fn(),
  },
});

export const ToTheOtherAccount = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Transfer' }),
    ).toBeVisible();
    await expect(
      canvas
        .getAllByRole('definition')
        .map((shown) => shown.textContent?.trim().replace(/\s/g, ' ')),
    ).toEqual([
      'Savings plan',
      '€ 200.00',
      'Wallet',
      'Savings',
      '01.12.2026',
      'For the holidays',
    ]);
    await expect(canvas.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/2$/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Back to the Account' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/accounts\/1$/));
    await expect(canvas.queryByRole('button', { name: 'Save' })).toBeNull();
  },
});

export const FromTheOtherAccount = meta.story({
  args: { transfer: { ...toSavings, amount: 20000, description: null } },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('definition')
        .map((shown) => shown.textContent?.trim().replace(/\s/g, ' ')),
    ).toEqual(['Savings plan', '€ 200.00', 'Savings', 'Wallet', '01.12.2026']);
  },
});

export const Delete = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete transfer' });
    await userEvent.click(open);
    await expect(
      await canvas.findByRole('dialog', { name: 'Delete “Savings plan”?' }),
    ).toHaveAccessibleDescription(
      "This deletes the transaction in “Wallet” and the one in “Savings”. This can't be undone.",
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(canvas.queryByRole('dialog', { hidden: true })).toBeNull(),
    );
    await expect(args.deleted).not.toHaveBeenCalled();

    await userEvent.click(open);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(args.deleted).toHaveBeenCalledOnce());
  },
});

export const NotDeleted = meta.story({
  args: { errors: [{ reason: 'outdated' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This transaction has been changed in the meantime',
    );
  },
});

export const Deleting = meta.story({
  args: { saving: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Delete transfer' }),
    ).toBeDisabled();
  },
});
