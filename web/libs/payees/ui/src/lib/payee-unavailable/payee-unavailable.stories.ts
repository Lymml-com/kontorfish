import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeUnavailable } from './payee-unavailable';

const meta = preview.meta({
  title: 'Payees/PayeeUnavailable',
  component: PayeeUnavailable,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(() => 'en', sharedTranslations, payeesTranslations),
      ],
    }),
  ],
  args: { page: 'payee', retry: fn() },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Payee' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const LoadingToEdit = meta.story({
  args: { page: 'edit', status: 'loading' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit payee' }),
    ).toBeVisible();
  },
});

export const Missing = meta.story({
  args: { status: 'missing' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Payee not found' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Go to your payees' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees(\?|$)/));
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your payee couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
