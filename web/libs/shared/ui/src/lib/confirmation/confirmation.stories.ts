import preview from '#storybook/preview';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { Confirmation } from './confirmation';

const meta = preview.meta({
  title: 'Shared/Confirmation',
  component: Confirmation,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    }),
  ],
  args: {
    question: 'Delete “Coffee”?',
    confirmLabel: 'Delete',
    answered: fn(),
  },
});

export const Confirmed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      await canvas.findByRole('dialog', { name: 'Delete “Coffee”?' }),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await userEvent.click(canvas.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(args.answered).toHaveBeenCalledExactlyOnceWith(true),
    );
  },
});

export const Cancelled = meta.story({
  args: { cancelLabel: 'Go back' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Go back' }),
    );

    await waitFor(() =>
      expect(args.answered).toHaveBeenCalledExactlyOnceWith(false),
    );
  },
});
