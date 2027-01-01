import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeList, PayeeView } from './payee-list';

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

const counted = (
  id: string,
  name: string,
  countedTransactions: number,
  expenses: number,
  income: number,
): PayeeView => ({
  id,
  name,
  countedTransactions,
  totals: countedTransactions ? [{ currency: 'EUR', expenses, income }] : [],
});
const rewe = counted('1', 'Rewe', 12, 30_000, 0);
const gym = counted('2', 'Gym', 0, 0, 0);
const employer = counted('3', 'Employer', 1, 0, 250_000);
/** More expenses than at Rewe, but most of it came back. */
const bookshop = counted('4', 'Bookshop', 3, 40_000, 35_050);
const aldi = counted('5', 'aldi', 0, 0, 0);

const meta = preview.meta({
  title: 'Payees/PayeeList',
  component: PayeeList,
  decorators: [translatedInto('en')],
  args: {
    status: 'loaded',
    payees: [rewe, gym, employer, bookshop, aldi],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    retry: fn(),
  },
});

/** Each cell of the table's body, row by row. */
const cells = (table: HTMLElement) =>
  [...table.querySelectorAll('tbody tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent?.trim()),
  );

const names = (table: HTMLElement) => cells(table).map(([name]) => name);

/** The payee with the most negative difference comes first, and those without transactions in the period come last. */
export const WithPayees = meta.story({
  play: async ({ canvas }) => {
    const table = canvas.getByRole('table', { name: 'Payees' });
    await expect(
      canvas
        .getAllByRole('columnheader')
        .map((header) => header.textContent?.replace(/[▲▼]/, '').trim()),
    ).toEqual(['Name', 'Expenses', 'Income', 'Difference', 'Transactions']);
    await expect(
      cells(table).map((row) => row.map((cell) => cell?.replace(/\s/, ' '))),
    ).toEqual([
      ['Rewe', '€ 300.00', '€ 0.00', '-€ 300.00', '12'],
      ['Bookshop', '€ 400.00', '€ 350.50', '-€ 49.50', '3'],
      ['Employer', '€ 0.00', '€ 2,500.00', '€ 2,500.00', '1'],
      ['aldi', '', '', '', '0'],
      ['Gym', '', '', '', '0'],
    ]);
    await expect(canvas.getByRole('link', { name: 'Rewe' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/payees\/1(\?|$)/),
    );
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

/** Payees without transactions in the period stay at the end, unless the list is sorted by name. */
export const Sorted = meta.story({
  play: async ({ canvas, userEvent }) => {
    const table = canvas.getByRole('table');
    const sortBy = (name: string) =>
      userEvent.click(canvas.getByRole('button', { name }));
    const last = ['aldi', 'Gym'];

    await sortBy('Expenses');
    await expect(names(table)).toEqual([
      'Bookshop',
      'Rewe',
      'Employer',
      ...last,
    ]);
    await sortBy('Expenses');
    await expect(names(table)).toEqual([
      'Employer',
      'Rewe',
      'Bookshop',
      ...last,
    ]);

    await sortBy('Income');
    await expect(names(table)).toEqual([
      'Employer',
      'Bookshop',
      'Rewe',
      ...last,
    ]);

    await sortBy('Transactions');
    await expect(names(table)).toEqual([
      'Rewe',
      'Bookshop',
      'Employer',
      ...last,
    ]);

    await sortBy('Difference');
    await expect(names(table)).toEqual([
      'Rewe',
      'Bookshop',
      'Employer',
      ...last,
    ]);
    await sortBy('Difference');
    await expect(names(table)).toEqual([
      'Employer',
      'Bookshop',
      'Rewe',
      ...last,
    ]);

    await sortBy('Name');
    await expect(names(table)).toEqual([
      'aldi',
      'Bookshop',
      'Employer',
      'Gym',
      'Rewe',
    ]);
    await sortBy('Name');
    await expect(names(table)).toEqual([
      'Rewe',
      'Gym',
      'Employer',
      'Bookshop',
      'aldi',
    ]);
  },
});

/** Like the payees, by any column, and with a page of its own. */
export const WithUnknownPayee = meta.story({
  args: {
    unknownPayee: {
      totals: [{ currency: 'EUR', expenses: 35_000, income: 7_500 }],
      countedTransactions: 2,
    },
  },
  play: async ({ canvas, userEvent }) => {
    const table = canvas.getByRole('table');
    const sortBy = (name: string) =>
      userEvent.click(canvas.getByRole('button', { name }));
    const last = ['aldi', 'Gym'];
    await expect(
      cells(table)[1].map((cell) => cell?.replace(/\s/, ' ')),
    ).toEqual(['Unknown payee', '€ 350.00', '€ 75.00', '-€ 275.00', '2']);
    await expect(
      canvas.getByRole('link', { name: 'Unknown payee' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/unknown(\?|$)/));
    await expect(names(table)).toEqual([
      'Rewe',
      'Unknown payee',
      'Bookshop',
      'Employer',
      ...last,
    ]);

    await sortBy('Expenses');
    await expect(names(table)).toEqual([
      'Bookshop',
      'Unknown payee',
      'Rewe',
      'Employer',
      ...last,
    ]);
    await sortBy('Income');
    await expect(names(table)).toEqual([
      'Employer',
      'Bookshop',
      'Unknown payee',
      'Rewe',
      ...last,
    ]);
    await sortBy('Transactions');
    await expect(names(table)).toEqual([
      'Rewe',
      'Bookshop',
      'Unknown payee',
      'Employer',
      ...last,
    ]);
    await sortBy('Name');
    await expect(names(table)).toEqual([
      'aldi',
      'Bookshop',
      'Employer',
      'Gym',
      'Rewe',
      'Unknown payee',
    ]);
  },
});

/** Nothing counts in the period, so it is among the payees without transactions. */
export const WithUnknownPayeeOutsideOfPeriod = meta.story({
  args: { unknownPayee: { totals: [], countedTransactions: 0 } },
  play: async ({ canvas }) => {
    await expect(names(canvas.getByRole('table'))).toEqual([
      'Rewe',
      'Bookshop',
      'Employer',
      'aldi',
      'Gym',
      'Unknown payee',
    ]);
  },
});

export const OnlyUnknownPayee = meta.story({
  args: {
    payees: [],
    unknownPayee: {
      totals: [{ currency: 'EUR', expenses: 1_000, income: 0 }],
      countedTransactions: 1,
    },
  },
  play: async ({ canvas }) => {
    await expect(names(canvas.getByRole('table'))).toEqual(['Unknown payee']);
    await expect(
      canvas.queryByText("You don't have any payees yet", { exact: false }),
    ).toBeNull();
  },
});

/** Payees with the same value are sorted by name in both directions. */
export const SortedWithEqualValues = meta.story({
  args: {
    payees: [
      counted('1', 'Zoo', 1, 500, 0),
      counted('2', 'Öffis', 1, 500, 0),
      counted('3', 'Post', 1, 500, 0),
    ],
  },
  play: async ({ canvas, userEvent }) => {
    const table = canvas.getByRole('table');
    await expect(names(table)).toEqual(['Öffis', 'Post', 'Zoo']);

    await userEvent.click(canvas.getByRole('button', { name: 'Difference' }));

    await expect(names(table)).toEqual(['Öffis', 'Post', 'Zoo']);
  },
});

/** The heading keeps the focus, and a screen reader learns the order from it. */
export const SortedWithKeyboard = meta.story({
  play: async ({ canvas, userEvent }) => {
    const table = canvas.getByRole('table');
    const orders = () =>
      canvas
        .getAllByRole('columnheader')
        .map((header) => header.getAttribute('aria-sort'));
    await expect(orders()).toEqual([null, null, null, 'ascending', null]);

    const income = canvas.getByRole('button', { name: 'Income' });
    while (document.activeElement !== income) await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(income).toHaveFocus();
    await expect(orders()).toEqual([null, null, 'descending', null, null]);
    await expect(names(table)[0]).toBe('Employer');

    await userEvent.keyboard(' ');
    await expect(income).toHaveFocus();
    await expect(orders()).toEqual([null, null, 'ascending', null, null]);
    await expect(names(table)[0]).toBe('Rewe');
  },
});

/** Another period is loading meanwhile, which changes neither the filter nor the order. */
export const KeepsFilterAndOrder = meta.story({
  render: (args) => ({
    props: { ...args, loading: false },
    template: `
      <button (click)="loading = !loading">Load</button>
      <kf-payee-list
        [status]="loading ? 'loading' : 'loaded'"
        [payees]="loading ? [] : payees"
        [format]="format"
      />`,
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Name' }));
    await userEvent.type(canvas.getByRole('searchbox'), 'e');

    await userEvent.click(canvas.getByRole('button', { name: 'Load' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
    await expect(canvas.queryByRole('table')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Load' }));

    await expect(canvas.getByRole('searchbox')).toHaveValue('e');
    await expect(names(canvas.getByRole('table'))).toEqual([
      'Employer',
      'Rewe',
    ]);
  },
});

/** Case and surrounding spaces don't matter, and the name can contain the text anywhere. */
export const Filtered = meta.story({
  play: async ({ canvas, userEvent }) => {
    const filter = canvas.getByRole('searchbox', { name: 'Filter by name' });
    const table = () => canvas.getByRole('table');

    await userEvent.tab();
    await expect(filter).toHaveFocus();
    await userEvent.keyboard(' SHOP ');
    await expect(names(table())).toEqual(['Bookshop']);

    await userEvent.clear(filter);
    await expect(names(table())).toHaveLength(5);
  },
});

/** The message is announced, because its element is there before. */
export const NothingMatches = meta.story({
  play: async ({ canvas, userEvent }) => {
    const message = canvas.getByRole('status');
    await expect(message).toBeEmptyDOMElement();

    await userEvent.type(canvas.getByRole('searchbox'), 'Edeka');

    await expect(message).toHaveTextContent('No payee matches “Edeka”.');
    await expect(canvas.queryByRole('table')).toBeNull();
  },
});

/** Also finds the unknown payee, by its name in the User's language. */
export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  args: { unknownPayee: { totals: [], countedTransactions: 0 } },
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole('table', { name: 'Zahlungspartner' }),
    ).toBeVisible();
    for (const name of [
      'Name',
      'Ausgaben',
      'Einnahmen',
      'Differenz',
      'Transaktionen',
    ]) {
      await expect(canvas.getByRole('button', { name })).toBeVisible();
    }

    const filter = canvas.getByRole('searchbox', {
      name: 'Nach Namen filtern',
    });
    await userEvent.type(filter, 'unbekannt');
    await expect(names(canvas.getByRole('table'))).toEqual([
      'Unbekannter Zahlungspartner',
    ]);

    await userEvent.clear(filter);
    await userEvent.type(filter, 'Edeka');

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Kein Zahlungspartner passt zu „Edeka“.',
    );
  },
});

/** A phone: the table scrolls, so the page doesn't scroll sideways. */
export const Narrow = meta.story({
  args: {
    payees: [
      counted(
        '1',
        'Donaudampfschifffahrtsgesellschaft'.repeat(2),
        1234,
        123_456_789,
        123_456_789,
      ),
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    canvasElement.style.width = '20rem';
    await expect(canvas.getByRole('table')).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
  },
});

export const Empty = meta.story({
  args: { payees: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "You don't have any payees yet. A payee appears here once a transaction or a recurring transaction names it.",
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(canvas.queryByRole('searchbox')).toBeNull();
  },
});

export const Loading = meta.story({
  args: { status: 'loading', payees: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const Failed = meta.story({
  args: { status: 'failed', payees: [] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your payees couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});
