import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeOverview } from './payee-overview';

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideRouter([]),
      provideTranslations(
        () => language,
        sharedTranslations,
        payeesTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'Payees/PayeeOverview',
  component: PayeeOverview,
  decorators: [translatedInto('en')],
  args: {
    payee: {
      id: '1',
      name: 'Rewe',
      totals: [{ currency: 'EUR', expenses: 123456, income: 2000 }],
    },
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    showAllTime: fn(),
    retry: fn(),
  },
});

/** Each label with its amount, whose spaces don't break. */
const amounts = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll('dt')].map((label) => [
    label.textContent?.trim(),
    label.nextElementSibling?.textContent?.trim().replace(/\s/g, ' '),
  ]);

export const ExpensesAndIncome = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { name: 'Rewe' })).toBeVisible();
    await expect(amounts(canvasElement)).toEqual([
      ['Expenses', '€ 1,234.56'],
      ['Income', '€ 20.00'],
      ['Difference', '-€ 1,214.56'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Edit payee' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/1\/edit(\?|$)/));
    await expect(
      canvas.getByRole('link', { name: 'Go to your payees' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees(\?|$)/));
  },
});

/** The difference would only repeat the expenses. */
export const OnlyExpenses = meta.story({
  args: {
    payee: {
      id: '1',
      name: 'Rewe',
      totals: [{ currency: 'EUR', expenses: 1290, income: 0 }],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(amounts(canvasElement)).toEqual([
      ['Expenses', '€ 12.90'],
      ['Income', '€ 0.00'],
    ]);
  },
});

export const OnlyIncome = meta.story({
  args: {
    payee: {
      id: '1',
      name: 'Employer',
      totals: [{ currency: 'EUR', expenses: 0, income: 300000 }],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(amounts(canvasElement)).toEqual([
      ['Expenses', '€ 0.00'],
      ['Income', '€ 3,000.00'],
    ]);
  },
});

/** Both cancel each other out, which is worth showing. */
export const RefundedInFull = meta.story({
  args: {
    payee: {
      id: '1',
      name: 'Rewe',
      totals: [{ currency: 'EUR', expenses: 500, income: 500 }],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(amounts(canvasElement)).toContainEqual([
      'Difference',
      '€ 0.00',
    ]);
  },
});

/** Never added together, and in the User's formats. */
export const SeveralCurrencies = meta.story({
  decorators: [translatedInto('de')],
  args: {
    payee: {
      id: '1',
      name: 'Hotel',
      totals: [
        { currency: 'EUR', expenses: 123456, income: 0 },
        { currency: 'JPY', expenses: 5000, income: 7000 },
      ],
    },
    format: {
      numbers: 'pointComma',
      currencyPosition: 'after',
      currencyDisplay: 'code',
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(amounts(canvasElement)).toEqual([
      ['Ausgaben', '1.234,56 EUR'],
      ['Einnahmen', '0,00 EUR'],
      ['Ausgaben', '5.000 JPY'],
      ['Einnahmen', '7.000 JPY'],
      ['Differenz', '2.000 JPY'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Zahlungspartner bearbeiten' }),
    ).toBeVisible();
  },
});

export const NothingCounted = meta.story({
  args: { payee: { id: '1', name: 'Gym', totals: [] }, allTime: true },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(
      canvas.getByText('There are no expenses or income with this payee yet.'),
    ).toBeVisible();
    await expect(amounts(canvasElement)).toEqual([]);
    await expect(
      canvas.getByRole('link', { name: 'Edit payee' }),
    ).toBeVisible();
  },
});

export const NothingInPeriod = meta.story({
  args: { payee: { id: '1', name: 'Gym', totals: [] } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByText(
        'There are no expenses or income with this payee in this period.',
      ),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show all time' }),
    );
    await expect(args.showAllTime).toHaveBeenCalledOnce();
  },
});

/** Another period was chosen. */
export const LoadingPeriod = meta.story({
  args: { payee: { id: '1', name: 'Rewe' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('heading', { name: 'Rewe' })).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading…');
    await expect(amounts(canvasElement)).toEqual([]);
  },
});

export const PeriodNotLoaded = meta.story({
  args: { payee: { id: '1', name: 'Rewe' }, failed: true },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your payee couldn't be loaded.",
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

const unknown = {
  id: null,
  name: null,
  exists: true,
  totals: [{ currency: 'EUR', expenses: 123456, income: 0 }],
};

/** It stands for no payee, so there is nothing to edit. */
export const UnknownPayee = meta.story({
  args: { payee: unknown },
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Unknown payee' }),
    ).toBeVisible();
    await expect(amounts(canvasElement)).toEqual([
      ['Expenses', '€ 1,234.56'],
      ['Income', '€ 0.00'],
    ]);
    await expect(canvas.getAllByRole('link')).toEqual([
      canvas.getByRole('link', { name: 'Go to your payees' }),
    ]);
  },
});

export const UnknownPayeeWithNothingInPeriod = meta.story({
  args: { payee: { ...unknown, totals: [] } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByText(
        'There are no expenses or income without a payee in this period.',
      ),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show all time' }),
    );
    await expect(args.showAllTime).toHaveBeenCalledOnce();
  },
});

/** Only what is upcoming or recurs lacks a payee. */
export const UnknownPayeeWithNothingCounted = meta.story({
  args: { payee: { ...unknown, totals: [] }, allTime: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('There are no expenses or income without a payee yet.'),
    ).toBeVisible();
  },
});

/** Another period wouldn't show anything either, so none is offered. */
export const NothingLacksPayee = meta.story({
  args: { payee: { ...unknown, exists: false, totals: [] } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'All expenses and income have a payee, including the recurring ones.',
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
});

export const NothingLacksPayeeInGerman = meta.story({
  decorators: [translatedInto('de')],
  args: { payee: { ...unknown, exists: false, totals: [] } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Unbekannter Zahlungspartner' }),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        'Alle Ausgaben und Einnahmen haben einen Zahlungspartner, auch die wiederkehrenden.',
      ),
    ).toBeVisible();
  },
});

export const UnknownPayeeNotLoaded = meta.story({
  args: { payee: { id: null, name: null }, failed: true },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The expenses and income without a payee couldn't be loaded.",
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

/** A phone: a long name wraps, so the page doesn't scroll sideways. */
export const Narrow = meta.story({
  args: {
    payee: {
      id: '1',
      name: 'Donaudampfschifffahrtsgesellschaft'.repeat(2),
      totals: [{ currency: 'EUR', expenses: 123456789012, income: 2000 }],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    canvasElement.style.width = '20rem';
    await expect(canvas.getByRole('heading')).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
  },
});
