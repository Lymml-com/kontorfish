import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { MergeConfirmation } from './merge-confirmation';

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideTranslations(
        () => language,
        sharedTranslations,
        payeesTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'Payees/MergeConfirmation',
  component: MergeConfirmation,
  decorators: [translatedInto('en')],
  args: {
    payee: {
      name: 'Rewe Markt',
      transactionCount: 12,
      recurringTransactionCount: 1,
    },
    kept: 'Rewe',
    answered: fn(),
  },
});

export const Confirmed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const dialog = await canvas.findByRole('dialog', {
      name: 'Merge “Rewe Markt” into “Rewe”?',
    });
    await expect(dialog).toHaveAccessibleDescription(
      /^“Rewe” stays and “Rewe Markt” disappears\. This moves to “Rewe”:\s*12 transactions\s*1 recurring transaction\s*This can't be undone\.$/,
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Merge' }));

    await waitFor(() =>
      expect(args.answered).toHaveBeenCalledExactlyOnceWith(true),
    );
  },
});

/** With the keyboard alone, which starts at the harmless choice. */
export const Cancelled = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveFocus(),
    );

    await userEvent.keyboard('{Enter}');

    await waitFor(() =>
      expect(args.answered).toHaveBeenCalledExactlyOnceWith(false),
    );
  },
});

/** Says nothing about what doesn't exist. */
export const OnlyRecurringInGerman = meta.story({
  decorators: [translatedInto('de')],
  args: {
    payee: {
      name: 'Fitness',
      transactionCount: 0,
      recurringTransactionCount: 2,
    },
    kept: 'Fitnessstudio',
  },
  play: async ({ canvas }) => {
    const dialog = await canvas.findByRole('dialog', {
      name: '„Fitness“ mit „Fitnessstudio“ zusammenführen?',
    });
    await expect(dialog).toHaveAccessibleDescription(
      /^„Fitnessstudio“ bleibt und „Fitness“ verschwindet\. Das geht auf „Fitnessstudio“ über:\s*2 wiederkehrende Transaktionen\s*Das lässt sich nicht rückgängig machen\.$/,
    );
    await expect(
      canvas.getByRole('button', { name: 'Zusammenführen' }),
    ).toBeVisible();
  },
});
