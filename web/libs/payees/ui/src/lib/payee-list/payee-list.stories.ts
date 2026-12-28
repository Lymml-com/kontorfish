import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeList } from './payee-list';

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
  title: 'Payees/PayeeList',
  component: PayeeList,
  decorators: [translatedInto('en')],
  args: {
    status: 'loaded',
    payees: [
      {
        id: '1',
        name: 'Gym',
        transactionCount: 0,
        recurringTransactionCount: 1,
      },
      {
        id: '2',
        name: 'Rewe',
        transactionCount: 12,
        recurringTransactionCount: 0,
      },
      {
        id: '3',
        name: 'Rewe Markt',
        transactionCount: 1,
        recurringTransactionCount: 2,
      },
    ],
    retry: fn(),
  },
});

/** Each cell of the table's body, row by row. */
const cells = (table: HTMLElement) =>
  [...table.querySelectorAll('tbody tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent?.trim()),
  );

export const WithPayees = meta.story({
  play: async ({ canvas }) => {
    const table = canvas.getByRole('table', { name: 'Payees' });
    await expect(
      canvas
        .getAllByRole('columnheader')
        .map((header) => header.textContent?.trim()),
    ).toEqual(['Name', 'Transactions', 'Recurring transactions']);
    await expect(cells(table)).toEqual([
      ['Gym', '0', '1'],
      ['Rewe', '12', '0'],
      ['Rewe Markt', '1', '2'],
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Rewe Markt' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/payees\/3\/edit$/));
    await expect(
      canvas.getByRole('link', { name: 'Go to your Accounts' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/$/));
  },
});

/** Case and surrounding spaces don't matter, and the name can contain the text anywhere. */
export const Filtered = meta.story({
  play: async ({ canvas, userEvent }) => {
    const filter = canvas.getByRole('searchbox', { name: 'Filter by name' });
    const names = () =>
      canvas.getAllByRole('rowheader').map((name) => name.textContent?.trim());

    await userEvent.tab();
    await expect(filter).toHaveFocus();
    await userEvent.keyboard(' MARKT ');
    await expect(names()).toEqual(['Rewe Markt']);

    await userEvent.clear(filter);
    await expect(names()).toEqual(['Gym', 'Rewe', 'Rewe Markt']);
  },
});

/** The message is announced, because its element is there before. */
export const NothingMatches = meta.story({
  play: async ({ canvas, userEvent }) => {
    const message = canvas.getByRole('status');
    await expect(message).toBeEmptyDOMElement();

    await userEvent.type(canvas.getByRole('searchbox'), 'Aldi');

    await expect(message).toHaveTextContent('No payee matches “Aldi”.');
    await expect(canvas.queryByRole('table')).toBeNull();
  },
});

export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole('table', { name: 'Zahlungspartner' }),
    ).toBeVisible();

    await userEvent.type(
      canvas.getByRole('searchbox', { name: 'Nach Namen filtern' }),
      'Aldi',
    );

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Kein Zahlungspartner passt zu „Aldi“.',
    );
  },
});

/** A phone: long names wrap, so the page doesn't scroll sideways. */
export const Narrow = meta.story({
  args: {
    payees: [
      {
        id: '1',
        name: 'Donaudampfschifffahrtsgesellschaft'.repeat(2),
        transactionCount: 1234,
        recurringTransactionCount: 12,
      },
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
