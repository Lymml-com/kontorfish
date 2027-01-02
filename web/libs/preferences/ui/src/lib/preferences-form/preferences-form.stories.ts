import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, within } from 'storybook/test';
import { preferencesTranslations } from '../translations/preferences.translations';
import { PreferencesForm, PreferencesView } from './preferences-form';

const defaults: PreferencesView = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
  dateFormat: 'automatic',
  timeZone: 'automatic',
  firstDayOfWeek: 'monday',
};

const chosen: PreferencesView = {
  language: 'en',
  numberFormat: 'pointComma',
  currencyPosition: 'before',
  currencyDisplay: 'code',
  dateFormat: 'dayMonthYearPoint',
  timeZone: 'America/New_York',
  firstDayOfWeek: 'sunday',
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
    preferences: defaults,
    automatic: {
      language: 'de',
      numberFormat: 'apostrophePoint',
      currencyPosition: 'after',
      currencyDisplay: 'symbol',
      dateFormat: 'dayMonthYearSlash',
      timeZone: 'Africa/Lagos',
    },
    saving: false,
    errors: [],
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
      ...defaults,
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
    await expect(canvas.getByText('Example amount:')).toHaveTextContent(
      'EUR 1.234,56',
    );
    await expect(canvas.getByLabelText('Date format')).toHaveDisplayValue(
      '31.12.2026',
    );
    await expect(canvas.getByText('Example date:')).toHaveTextContent(
      '31.12.2026',
    );
    await expect(
      canvas.getByLabelText('First day of the week'),
    ).toHaveDisplayValue('Sunday');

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
    const example = canvas.getByText('Example amount:');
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
      ...defaults,
      currencyDisplay: 'code',
    });
  },
});

export const ExampleDate = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const dateFormat = canvas.getByLabelText('Date format');
    const example = canvas.getByText('Example date:');
    await expect(dateFormat).toHaveDisplayValue('Automatic (31/12/2026)');
    await expect(example).toHaveTextContent('31/12/2026');

    for (const date of ['31.12.2026', '12/31/2026', '2026-12-31']) {
      await userEvent.selectOptions(dateFormat, date);
      await expect(example).toHaveTextContent(date);
    }
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...defaults,
      dateFormat: 'yearMonthDay',
    });
  },
});

/** The only one without "Automatic": it is Monday until the User chooses another day. */
export const ChooseFirstDayOfWeek = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const firstDay = canvas.getByLabelText('First day of the week');
    await expect(firstDay).toHaveDisplayValue('Monday');
    const options = within(firstDay).getAllByRole('option');
    await expect(options.map(({ textContent }) => textContent)).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);

    await userEvent.selectOptions(firstDay, 'Saturday');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...defaults,
      firstDayOfWeek: 'saturday',
    });
  },
});

const suggestionsOf = (field: HTMLElement) =>
  [...((field as HTMLInputElement).list?.options ?? [])].map(
    ({ value }) => value,
  );

export const ChooseTimeZone = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const timeZone = canvas.getByLabelText('Time zone');
    await expect(timeZone).toHaveValue('');
    await expect(timeZone).toHaveAttribute('placeholder', 'Automatic');
    await expect(timeZone).toHaveAccessibleDescription(
      /On this device, “Automatic” is Africa\/Lagos \(UTC\+1\)\.$/,
    );
    const suggestions = suggestionsOf(timeZone);
    await expect(suggestions[0]).toBe('Automatic');
    await expect(suggestions).toEqual(
      expect.arrayContaining([
        'Asia/Tokyo (UTC+9)',
        'America/Sao Paulo (UTC-3)',
        'UTC (UTC+0)',
        expect.stringMatching(/^Europe\/Rome \(UTC\+[12]\)$/),
        // Chromium itself lists these only by their former names.
        'Asia/Kolkata (UTC+5:30)',
        'Asia/Ho Chi Minh (UTC+7)',
        expect.stringMatching(/^Europe\/Kyiv \(UTC\+[23]\)$/),
      ]),
    );
    await expect(new Set(suggestions).size).toBe(suggestions.length);

    const save = canvas.getByRole('button', { name: 'Save' });
    for (const [text, name] of [
      ['America/Sao Paulo (UTC-3)', 'America/Sao_Paulo'],
      ['UTC (UTC+0)', 'UTC'],
      [' asia/tokyo ', 'Asia/Tokyo'],
      ['asia/kolkata', 'Asia/Kolkata'],
      ['Asia/Calcutta', 'Asia/Calcutta'],
      ['est5edt', 'EST5EDT'],
      // The browser knows it only as America/Los_Angeles, which nobody typed.
      ['us/pacific', 'us/pacific'],
      ['Automatic', 'automatic'],
      [' ', 'automatic'],
    ]) {
      await userEvent.clear(timeZone);
      await userEvent.type(timeZone, text);
      await userEvent.click(save);
      await expect(args.submitted).toHaveBeenLastCalledWith({
        ...defaults,
        timeZone: name,
      });
    }
  },
});

export const ChosenTimeZone = meta.story({
  args: { preferences: chosen },
  play: async ({ args, canvas, userEvent }) => {
    const timeZone = canvas.getByLabelText('Time zone');
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect((timeZone as HTMLInputElement).value).toMatch(
      /^America\/New York \(UTC-[45]\)$/,
    );
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(chosen);

    await userEvent.clear(timeZone);
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith({
      ...chosen,
      timeZone: 'automatic',
    });
  },
});

/** Chosen in another browser, for example, that knows newer names. */
export const TimeZoneUnknownToThisBrowser = meta.story({
  args: { preferences: { ...defaults, timeZone: 'Mars/Olympus_Mons' } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Time zone')).toHaveValue(
      'Mars/Olympus Mons',
    );
    await userEvent.selectOptions(canvas.getByLabelText('Language'), 'English');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...defaults,
      language: 'en',
      timeZone: 'Mars/Olympus_Mons',
    });
  },
});

export const TimeZoneRejected = meta.story({
  args: {
    errors: [{ reason: 'invalidInput', code: 'timeZone.unknown', params: {} }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Kontorfish doesn't know this time zone. Choose one of the suggestions, such as Europe/Berlin.",
    );
  },
});

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(save);

    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

export const SaveFailed = meta.story({
  args: { errors: [{ reason: 'notSaved' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Preferences couldn't be saved. Try again in a moment.",
    );
  },
});
