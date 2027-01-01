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
    today: '2027-01-01',
    neighbours: {
      back: { kind: 'twelveMonths', from: '2025-01-02', to: '2026-01-01' },
    },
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
      'Custom period',
    ]);

    await userEvent.tab();
    await expect(
      canvas.getByRole('button', { name: 'Previous period' }),
    ).toHaveFocus();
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
  args: { period: 'allTime', days: {}, neighbours: {} },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue('All time');
    await expect(canvas.getByText('Everything up to today')).toBeVisible();

    for (const button of canvas.getAllByRole('button')) {
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(button);
    }
    await expect(args.chosen).not.toHaveBeenCalled();
  },
});

const november = {
  period: { kind: 'month', from: '2026-11-01', to: '2026-11-30' },
  days: { from: '2026-11-01', to: '2026-11-30' },
  neighbours: {
    back: { kind: 'month', from: '2026-10-01', to: '2026-10-31' },
    forward: { kind: 'month', from: '2026-12-01', to: '2026-12-31' },
  },
} as const;

/** The days change in a live region, so a screen reader reads them after each press. */
export const ShiftedMonth = meta.story({
  args: november,
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole('combobox', { name: 'Period' });
    await expect(field).toHaveDisplayValue('November 2026');
    await expect(canvas.getByText('11/01/2026 to 11/30/2026')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    const back = canvas.getByRole('button', { name: 'Previous period' });
    await userEvent.click(back);
    await expect(args.chosen).toHaveBeenLastCalledWith(
      november.neighbours.back,
    );
    await expect(back).toHaveFocus();

    const forward = canvas.getByRole('button', { name: 'Next period' });
    await userEvent.click(forward);
    await expect(args.chosen).toHaveBeenLastCalledWith(
      november.neighbours.forward,
    );
    await expect(forward).toHaveFocus();
  },
});

/** It isn't disabled, which would take the focus from it when the period with today is reached. */
export const ContainsToday = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const forward = canvas.getByRole('button', { name: 'Next period' });
    await expect(forward).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(forward);
    await expect(args.chosen).not.toHaveBeenCalled();
    await expect(forward).toHaveFocus();
    await expect(
      canvas.getByRole('button', { name: 'Previous period' }),
    ).not.toHaveAttribute('aria-disabled');
  },
});

export const ShiftedDay = meta.story({
  args: {
    period: { kind: 'day', from: '2026-12-30', to: '2026-12-30' },
    days: { from: '2026-12-30', to: '2026-12-30' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue('12/30/2026');
  },
});

export const ShiftedWeek = meta.story({
  args: {
    period: { kind: 'week', from: '2026-12-21', to: '2026-12-27' },
    days: { from: '2026-12-21', to: '2026-12-27' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue(
      'Week from 12/21/2026',
    );
  },
});

export const ShiftedYear = meta.story({
  args: {
    period: { kind: 'year', from: '2025-01-01', to: '2025-12-31' },
    days: { from: '2025-01-01', to: '2025-12-31' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue('2025');
  },
});

/** Choosing it only shows the fields. They start with the period shown so far, but not with days to come. */
export const EntersCustom = meta.story({
  args: {
    period: 'thisMonth',
    days: { from: '2027-01-01', to: '2027-01-31' },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByLabelText('First day')).toBeNull();

    const field = canvas.getByRole('combobox');
    await userEvent.selectOptions(field, 'Custom period');
    const first = canvas.getByLabelText('First day');
    const last = canvas.getByLabelText('Last day');
    await expect(first).toHaveValue('2027-01-01');
    await expect(last).toHaveValue('2027-01-01');
    await expect(field).toHaveDisplayValue('Custom period');
    await expect(args.chosen).not.toHaveBeenCalled();

    await userEvent.clear(first);
    await userEvent.type(first, '2026-12-12');
    await userEvent.clear(last);
    await userEvent.type(last, '2026-12-12');
    await userEvent.click(canvas.getByRole('button', { name: 'Show period' }));
    await expect(args.chosen).toHaveBeenCalledExactlyOnceWith({
      kind: 'custom',
      from: '2026-12-12',
      to: '2026-12-12',
    });
  },
});

const holiday = {
  period: { kind: 'custom', from: '2026-12-12', to: '2026-12-20' },
  days: { from: '2026-12-12', to: '2026-12-20' },
} as const;

/** What was entered stays. */
export const RejectsInvalidDays = meta.story({
  args: holiday,
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue(
      'Custom period',
    );
    const first = canvas.getByLabelText('First day');
    const last = canvas.getByLabelText('Last day');
    const show = canvas.getByRole('button', { name: 'Show period' });
    await expect(first).toHaveValue('2026-12-12');

    await userEvent.clear(last);
    await userEvent.type(last, '2026-12-11');
    await userEvent.click(show);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The last day can't be before the first.",
    );
    await expect(last).toHaveAccessibleDescription(
      "The last day can't be before the first.",
    );
    await expect(last).toBeInvalid();

    await userEvent.clear(last);
    await userEvent.type(last, '2027-01-02');
    await userEvent.click(show);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The last day can't be after today.",
    );
    await expect(last).toHaveValue('2027-01-02');

    await userEvent.clear(first);
    await userEvent.click(show);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Enter both days.',
    );
    await expect(args.chosen).not.toHaveBeenCalled();

    await userEvent.clear(first);
    await userEvent.type(first, '2026-12-13');
    await userEvent.clear(last);
    await userEvent.type(last, '2027-01-01');
    await userEvent.click(show);
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(args.chosen).toHaveBeenCalledExactlyOnceWith({
      kind: 'custom',
      from: '2026-12-13',
      to: '2027-01-01',
    });
  },
});

export const LeavesCustom = meta.story({
  args: holiday,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByRole('combobox'), 'This year');
    await expect(args.chosen).toHaveBeenCalledExactlyOnceWith('thisYear');
    await expect(canvas.queryByLabelText('First day')).toBeNull();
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

export const GermanShiftedMonth = meta.story({
  decorators: [translatedInto('de')],
  args: {
    period: { kind: 'month', from: '2026-12-01', to: '2026-12-31' },
    days: { from: '2026-12-01', to: '2026-12-31' },
    dateFormat: 'dayMonthYearPoint',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue(
      'Dezember 2026',
    );
    await expect(
      canvas.getByRole('button', { name: 'Voriger Zeitraum' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Nächster Zeitraum' }),
    ).toBeVisible();
  },
});

export const GermanCustom = meta.story({
  decorators: [translatedInto('de')],
  args: { ...holiday, dateFormat: 'dayMonthYearPoint' },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('combobox')).toHaveDisplayValue(
      'Eigener Zeitraum',
    );
    await expect(canvas.getByLabelText('Erster Tag')).toHaveValue('2026-12-12');
    const last = canvas.getByLabelText('Letzter Tag');
    await userEvent.clear(last);
    await userEvent.type(last, '2026-12-01');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Zeitraum anzeigen' }),
    );
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Der letzte Tag kann nicht vor dem ersten liegen.',
    );
  },
});
