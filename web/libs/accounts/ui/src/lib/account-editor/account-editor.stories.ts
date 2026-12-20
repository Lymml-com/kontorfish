import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { accountsTranslations } from '../translations/accounts.translations';
import { AccountEditor } from './account-editor';

const meta = preview.meta({
  title: 'Accounts/AccountEditor',
  component: AccountEditor,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          accountsTranslations,
        ),
      ],
    }),
  ],
  args: {
    status: 'loaded',
    account: { name: 'Wallet', type: 'cash', currency: 'EUR' },
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    retry: fn(),
    submitted: fn(),
  },
});

export const Loaded = meta.story({
  args: { errors: [{ reason: 'invalidInput', code: 'name.missing' }] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Name')).toHaveValue('Wallet');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Enter a name.');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledOnce();
  },
});

export const Loading = meta.story({
  args: { status: 'loading', account: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
    await expect(canvas.queryByLabelText('Name')).toBeNull();
  },
});

export const Missing = meta.story({
  args: { status: 'missing', account: undefined },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Account not found' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

export const Failed = meta.story({
  args: { status: 'failed', account: undefined },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Account couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
