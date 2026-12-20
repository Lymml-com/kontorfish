import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { preferencesTranslations } from '../translations/preferences.translations';
import { PreferencesForm } from './preferences-form';

const meta = preview.meta({
  title: 'Preferences/PreferencesForm',
  component: PreferencesForm,
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'en',
          sharedTranslations,
          preferencesTranslations,
        ),
      ],
    }),
  ],
  args: {
    preferences: { language: 'automatic' },
    automatic: { language: 'de' },
    saving: false,
    saveFailed: false,
    submitted: fn(),
  },
});

export const Automatic = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const language = canvas.getByLabelText('Language');
    await expect(language).toHaveDisplayValue('Automatic (Deutsch)');

    await userEvent.selectOptions(language, 'English');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      language: 'en',
    });
  },
});

export const Chosen = meta.story({
  args: { preferences: { language: 'en' } },
  play: async ({ args, canvas, userEvent }) => {
    const language = canvas.getByLabelText('Language');
    await expect(language).toHaveDisplayValue('English');

    await userEvent.selectOptions(language, 'Automatic (Deutsch)');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      language: 'automatic',
    });
  },
});

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
  },
});

export const SaveFailed = meta.story({
  args: { saveFailed: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Preferences couldn't be saved. Try again in a moment.",
    );
  },
});
