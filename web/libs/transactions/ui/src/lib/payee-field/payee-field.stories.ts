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
  args: { initial: '', accounts: [savings, visa], payees: [], saved: null },
});

/** The names of the suggestions in each group, by what a screen reader calls it. */
const groups = (canvas: { getByRole: (role: string) => HTMLElement }) =>
  within(canvas.getByRole('listbox'))
    .getAllByRole('group')
    .map((group) => [
      group.getAttribute('aria-label'),
      ...within(group)
        .getAllByRole('option')
        .map((option) => option.textContent?.trim()),
    ]);

const separators = (canvas: { getByRole: (role: string) => HTMLElement }) =>
  within(canvas.getByRole('listbox'))
    .getAllByRole('group')
    .filter((group) => getComputedStyle(group).borderTopStyle !== 'none')
    .length;

/** Without another Account or a payee, it is an ordinary text field. */
export const NothingToSuggest = meta.story({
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

    await expect(canvas.getByRole('listbox')).toHaveAccessibleName(
      'Suggestions',
    );
    await expect(payee).toHaveAttribute('aria-expanded', 'true');
    await expect(groups(canvas)).toEqual([['Your Accounts', 'Savings']]);
    await expect(separators(canvas)).toBe(0);
  },
});

const recent = ['Rewe', 'Savings', 'Old bakery', 'Bakery', 'Doctor'];

/** The most recently used ones, at most 8, below the Accounts and a separator. */
export const SuggestingPayees = meta.story({
  args: { payees: [...recent, 'Farm', 'Florist', 'Gym', 'Landlord'] },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.click(payee);
    await expect(groups(canvas)).toEqual([
      ['Your Accounts', 'Savings', 'Visa'],
      ['Payees', ...recent, 'Farm', 'Florist', 'Gym'],
    ]);
    await expect(separators(canvas)).toBe(1);

    // Those that start with the text come first.
    await userEvent.type(payee, 'BAK');
    await expect(groups(canvas)).toEqual([['Payees', 'Bakery', 'Old bakery']]);
    await expect(separators(canvas)).toBe(0);

    await userEvent.click(canvas.getByRole('option', { name: 'Old bakery' }));
    await expect(payee).toHaveValue('Old bakery');
    await expect(canvas.queryByRole('listbox')).toBeNull();
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
});

/** Also in an Account that has no others to transfer to. */
export const OnlyPayees = meta.story({
  args: { accounts: [], payees: recent },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveAccessibleDescription(/^Optional\.\s*$/);
    await userEvent.click(payee);
    await expect(groups(canvas)).toEqual([['Payees', ...recent]]);
    await expect(separators(canvas)).toBe(0);
  },
});

export const PayeesNotLoaded = meta.story({
  args: { payees: null },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.click(payee);
    await expect(groups(canvas)).toEqual([
      ['Your Accounts', 'Savings', 'Visa'],
    ]);
    await userEvent.type(payee, 'Rewe');
    await expect(payee).toHaveValue('Rewe');
    await expect(canvas.queryByRole('listbox')).toBeNull();
  },
});

/** Typing the name means the Account, but the payee can be picked. */
export const PayeeNamedLikeAnAccount = meta.story({
  args: { payees: recent },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'savings');
    await expect(groups(canvas)).toEqual([
      ['Your Accounts', 'Savings'],
      ['Payees', 'Savings'],
    ]);
    await expect(status).toHaveTextContent('to “Savings”');

    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Payees' })).getByRole(
        'option',
        { name: 'Savings' },
      ),
    );
    await expect(payee).toHaveValue('Savings');
    await expect(status).toBeEmptyDOMElement();
  },
});

export const PayeeByKeyboard = meta.story({
  args: { payees: recent },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    payee.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    const active = within(
      canvas.getByRole('group', { name: 'Payees' }),
    ).getByRole('option', { name: 'Rewe', selected: true });
    await expect(payee).toHaveAttribute('aria-activedescendant', active.id);
    await userEvent.keyboard('{Enter}');

    await expect(payee).toHaveValue('Rewe');
    await expect(canvas.queryByRole('listbox')).toBeNull();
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
