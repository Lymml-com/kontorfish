import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { StartingBalanceDetails } from './starting-balance-details';

const meta = preview.meta({
  title: 'Transactions/StartingBalanceDetails',
  component: StartingBalanceDetails,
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
    startingBalance: {
      account: { id: '1', name: 'Wallet', currency: 'EUR' },
      amount: -121250,
      date: '2026-12-31',
    },
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    error: null,
    busy: false,
    edit: fn(),
    deleted: fn(),
  },
});

export const Shown = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Starting balance' }),
    ).toBeVisible();
    const texts = (role: string) =>
      canvas
        .getAllByRole(role)
        .map(({ textContent }) => textContent?.trim().replace(/\s+/g, ' '));
    await expect(texts('term')).toEqual(['Amount', 'Date', 'Account']);
    await expect(texts('definition')).toEqual([
      '-€ 1,212.50',
      '31.12.2026',
      'Wallet',
    ]);
    await expect(
      canvas.getByText(
        'The Account held this amount at the start of that day.',
      ),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Wallet' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Correct starting balance' }),
    );
    await expect(args.edit).toHaveBeenCalledOnce();
  },
});

export const Delete = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', {
      name: 'Delete starting balance',
    });
    await userEvent.click(open);
    await expect(
      await screen.findByRole('dialog', {
        name: 'Delete the starting balance?',
      }),
    ).toHaveAccessibleDescription(
      "The Account then starts at zero. This can't be undone.",
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(open).toHaveFocus();

    await userEvent.click(open);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(args.deleted).toHaveBeenCalledExactlyOnceWith(
        args.startingBalance,
      ),
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const Busy = meta.story({
  args: { busy: true },
  play: async ({ args, canvas, userEvent }) => {
    for (const name of [
      'Correct starting balance',
      'Delete starting balance',
    ]) {
      const button = canvas.getByRole('button', { name });
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(button);
    }

    await expect(args.edit).not.toHaveBeenCalled();
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const NotDeleted = meta.story({
  args: { error: 'notDeleted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The starting balance couldn't be deleted. Check your connection and try again.",
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { error: 'maybeDeleted' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'the starting balance may have been deleted or not',
    );
  },
});

export const Outdated = meta.story({
  args: { error: 'outdated' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'The starting balance has been changed in the meantime, so nothing was deleted. This is its current state.',
    );
  },
});
