import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { OtherAccount } from './other-account';

const meta = preview.meta({
  title: 'Shared/OtherAccount',
  component: OtherAccount,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(() => 'en', sharedTranslations),
      ],
    }),
  ],
  args: { account: { id: '2', name: 'Savings' }, amount: -5000 },
});

export const GoesTo = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'To' })).toHaveTextContent(
      '→',
    );
    await expect(canvas.getByRole('link', { name: 'Savings' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/2$/),
    );
  },
});

export const ComesFrom = meta.story({
  args: { amount: 5000 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('img', { name: 'From' })).toHaveTextContent(
      '←',
    );
    await expect(canvas.getByRole('link', { name: 'Savings' })).toBeVisible();
  },
});
