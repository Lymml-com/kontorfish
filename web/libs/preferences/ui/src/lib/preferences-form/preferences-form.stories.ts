import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { preferencesTranslations } from '../translations/preferences.translations';
import { PreferencesForm, PreferencesView } from './preferences-form';

const allAutomatic: PreferencesView = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
};

const chosen: PreferencesView = {
  language: 'en',
  numberFormat: 'pointComma',
  currencyPosition: 'before',
  currencyDisplay: 'code',
};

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
    preferences: allAutomatic,
    automatic: {
      language: 'de',
      numberFormat: 'apostrophePoint',
      currencyPosition: 'after',
      currencyDisplay: 'symbol',
    },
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
      ...allAutomatic,
      language: 'en',
    });
  },
});

export const Chosen = meta.story({
  args: { preferences: chosen },
  play: async ({ args, canvas, userEvent }) => {
    const language = canvas.getByLabelText('Language');
    await expect(language).toHaveDisplayValue('English');
    await expect(canvas.getByLabelText('Number format')).toHaveDisplayValue(
      '1.234,56',
    );
    await expect(canvas.getByLabelText('Currency position')).toHaveDisplayValue(
      'Before the amount',
    );
    await expect(canvas.getByLabelText('Show currency as')).toHaveDisplayValue(
      'Code: EUR',
    );
    await expect(canvas.getByRole('status')).toHaveTextContent('EUR 1.234,56');

    await userEvent.selectOptions(language, 'Automatic (Deutsch)');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...chosen,
      language: 'automatic',
    });
  },
});

/** The example shows what is chosen, also before it is saved. */
export const Example = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const numberFormat = canvas.getByLabelText('Number format');
    const position = canvas.getByLabelText('Currency position');
    const display = canvas.getByLabelText('Show currency as');
    const example = canvas.getByRole('status');
    await expect(numberFormat).toHaveDisplayValue("Automatic (1'234.56)");
    await expect(position).toHaveDisplayValue('Automatic (After the amount)');
    await expect(display).toHaveDisplayValue('Automatic (Symbol: €)');
    await expect(example).toHaveTextContent("1'234.56 €");

    for (const [select, option, amount] of [
      [numberFormat, 'commaPoint', '1,234.56 €'],
      [numberFormat, 'spaceComma', '1 234,56 €'],
      [numberFormat, 'apostrophePoint', "1'234.56 €"],
      [numberFormat, 'pointComma', '1.234,56 €'],
      [position, 'before', '€ 1.234,56'],
      [display, 'code', 'EUR 1.234,56'],
      [position, 'after', '1.234,56 EUR'],
      [display, 'symbol', '1.234,56 €'],
      [position, 'before', '€ 1.234,56'],
      [position, 'automatic', '1.234,56 €'],
      [display, 'code', '1.234,56 EUR'],
      [numberFormat, 'automatic', "1'234.56 EUR"],
    ] as const) {
      await userEvent.selectOptions(select, option);
      await expect(example).toHaveTextContent(amount);
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...allAutomatic,
      currencyDisplay: 'code',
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
