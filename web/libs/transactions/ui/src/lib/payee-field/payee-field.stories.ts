import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, within } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { PayeeField } from './payee-field';

const savings = { id: '2', name: 'Savings' };
const visa = { id: '3', name: 'Visa' };

const meta = preview.meta({
  title: 'Transactions/PayeeField',
  component: PayeeField,
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    }),
  ],
  args: { initial: '', accounts: [savings, visa], saved: null },
});

/** Without another Account, it is an ordinary text field. */
export const WithoutAccounts = meta.story({
  args: { accounts: [], initial: 'Corner shop' },
  play: async ({ canvas }) => {
    const payee = canvas.getByRole('textbox', { name: 'Payee' });
    await expect(payee).toHaveValue('Corner shop');
    await expect(canvas.getByText('Optional.')).toBeVisible();
  },
});

export const Empty = meta.story({
  play: async ({ canvas }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveValue('');
    await expect(payee).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
});

export const SavedPayee = meta.story({
  args: { initial: 'Corner shop' },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Corner shop');
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
});

export const Suggesting = meta.story({
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.type(payee, 'sav');

    const accounts = await canvas.findByRole('listbox', {
      name: 'Your Accounts',
    });
    await expect(payee).toHaveAttribute('aria-expanded', 'true');
    await expect(
      within(accounts)
        .getAllByRole('option')
        .map((option) => option.textContent?.trim()),
    ).toEqual(['Savings']);
  },
});

export const PickedAccount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(await canvas.findByRole('option', { name: 'Visa' }));

    await expect(canvas.getByLabelText('Payee')).toHaveValue('Visa');
    await expect(canvas.queryByRole('listbox')).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent('“Visa”');
  },
});

/** The same as picking it, whatever the case, and announced while the suggestions are still open. */
export const TypedAccount = meta.story({
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'savings');

    await expect(status).toHaveTextContent('to “Savings”');
    const suggestions = canvas.getByRole('listbox').getBoundingClientRect();
    await expect(suggestions.top).toBeGreaterThanOrEqual(
      status.getBoundingClientRect().bottom,
    );

    await userEvent.type(payee, ' bank');
    await expect(status).toBeEmptyDOMElement();
  },
});

export const SavedTransfer = meta.story({
  args: { saved: savings },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Savings');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'also changes the transaction in “Savings”',
    );
  },
});

export const MovedTransfer = meta.story({
  args: { saved: savings },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(await canvas.findByRole('option', { name: 'Visa' }));

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'the transaction in “Savings” moves to “Visa”',
    );
  },
});

export const MovedTransferByTyping = meta.story({
  args: { saved: savings },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'visa');

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'the transaction in “Savings” moves to “Visa”',
    );
  },
});

export const EndedTransfer = meta.story({
  args: { saved: savings },
  play: async ({ canvas, userEvent }) => {
    await userEvent.clear(canvas.getByLabelText('Payee'));

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'deletes the transaction in “Savings”',
    );
  },
});
