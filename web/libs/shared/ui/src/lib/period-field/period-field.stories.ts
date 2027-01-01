import preview from '#storybook/preview';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { PeriodField } from './period-field';

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [provideTranslations(() => language, sharedTranslations)],
  });

const meta = preview.meta({
  title: 'Shared/PeriodField',
  component: PeriodField,
  decorators: [translatedInto('en')],
  args: {
    period: 'last12Months',
    days: { from: '2026-01-02', to: '2027-01-01' },
    dateFormat: 'monthDayYearSlash',
    chosen: fn(),
  },
});

const optionsOf = (field: HTMLElement) =>
  [...field.querySelectorAll('option')].map((option) =>
    option.textContent?.trim(),
  );

/** The days are the field's description, so a screen reader reads them with it, and when they change. */
export const ReadyMade = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole('combobox', { name: 'Period' });
    await expect(field).toHaveDisplayValue('Last 12 months');
    await expect(field).toHaveAccessibleDescription('01/02/2026 to 01/01/2027');
    await expect(optionsOf(field)).toEqual([
      'Last 7 days',
      'Last 30 days',
      'Last 90 days',
      'Last 12 months',
      'Today',
      'Yesterday',
      'This week',
      'Previous week',
      'This month',
      'Previous month',
      'This year',
      'Previous year',
      'All time',
    ]);

    await userEvent.tab();
    await expect(field).toHaveFocus();
    await userEvent.selectOptions(field, 'Previous month');
    await expect(args.chosen).toHaveBeenCalledExactlyOnceWith('previousMonth');
  },
});

export const SingleDay = meta.story({
  args: {
    period: 'yesterday',
    days: { from: '2026-12-31', to: '2026-12-31' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue('Yesterday');
    await expect(canvas.getByText('12/31/2026')).toBeVisible();
  },
});

export const AllTime = meta.story({
  args: { period: 'allTime', days: {} },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue('All time');
    await expect(canvas.getByText('Everything up to today')).toBeVisible();
  },
});

export const German = meta.story({
  decorators: [translatedInto('de')],
  args: { dateFormat: 'dayMonthYearPoint' },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('combobox', { name: 'Zeitraum' });
    await expect(field).toHaveDisplayValue('Letzte 12 Monate');
    await expect(field).toHaveAccessibleDescription(
      '02.01.2026 bis 01.01.2027',
    );
  },
});
