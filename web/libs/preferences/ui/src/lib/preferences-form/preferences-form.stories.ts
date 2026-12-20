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
    preferences: { language: 'automatic', numberFormat: 'automatic' },
    automatic: { language: 'de', numberFormat: 'apostrophePoint' },
    formatLanguage: 'en-US',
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
      numberFormat: 'automatic',
    });
  },
});

export const Chosen = meta.story({
  args: { preferences: { language: 'en', numberFormat: 'pointComma' } },
  play: async ({ args, canvas, userEvent }) => {
    const language = canvas.getByLabelText('Language');
    await expect(language).toHaveDisplayValue('English');
    await expect(canvas.getByLabelText('Number format')).toHaveDisplayValue(
      '1.234,56',
    );
    await expect(canvas.getByRole('status')).toHaveTextContent('€1.234,56');

    await userEvent.selectOptions(language, 'Automatic (Deutsch)');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      language: 'automatic',
      numberFormat: 'pointComma',
    });
  },
});

/** The example shows the number format that is chosen, also before it is saved. */
export const NumberFormats = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const numberFormat = canvas.getByLabelText('Number format');
    const example = canvas.getByRole('status');
    await expect(numberFormat).toHaveDisplayValue("Automatic (1'234.56)");
    await expect(example).toHaveTextContent("€1'234.56");

    for (const [option, amount] of [
      ['pointComma', '€1.234,56'],
      ['commaPoint', '€1,234.56'],
      ['spaceComma', '€1 234,56'],
      ['apostrophePoint', "€1'234.56"],
      ['automatic', "€1'234.56"],
      ['pointComma', '€1.234,56'],
    ]) {
      await userEvent.selectOptions(numberFormat, option);
      await expect(example).toHaveTextContent(amount);
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      language: 'automatic',
      numberFormat: 'pointComma',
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
