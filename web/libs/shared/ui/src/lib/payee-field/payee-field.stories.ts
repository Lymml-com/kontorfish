import preview from '#storybook/preview';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, within } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { PayeeField } from './payee-field';

const savings = { id: '2', name: 'Savings' };
const visa = { id: '3', name: 'Visa' };

const payeesNamed = (...names: string[]) =>
  names.map((name) => ({ id: `payee ${name}`, name }));

const meta = preview.meta({
  title: 'Shared/PayeeField',
  component: PayeeField,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    }),
  ],
  args: {
    initial: null,
    accounts: [savings, visa],
    payees: [],
    saved: null,
    errors: [],
  },
  // Like a form, which knows what saving does with an Account.
  render: (args) => ({
    props: args,
    template: `
      <kf-payee-field
        #payee
        [initial]="initial"
        [accounts]="accounts"
        [payees]="payees"
        [saved]="saved"
        [errors]="errors"
      >
        @if (payee.account(); as account) {
          Goes to “{{ account.name }}”.
        }
      </kf-payee-field>
    `,
  }),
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

const icon = (canvasElement: HTMLElement) => canvasElement.querySelector('svg');

const existing = 'This payee already exists.';
const isNew = 'This is a new payee.';

/** Without another Account or a payee, it is an ordinary text field. */
export const NothingToSuggest = meta.story({
  args: {
    accounts: [],
    initial: { id: 'payee Corner shop', name: 'Corner shop' },
  },
  play: async ({ canvas }) => {
    const payee = canvas.getByRole('textbox', { name: 'Payee' });
    await expect(payee).toHaveValue('Corner shop');
    await expect(canvas.getByText('Optional.')).toBeVisible();
  },
});

export const Empty = meta.story({
  play: async ({ canvas, canvasElement }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveValue('');
    await expect(payee).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await expect(icon(canvasElement)).toBeNull();
  },
});

export const SavedPayee = meta.story({
  args: {
    initial: { id: 'payee Corner shop', name: 'Corner shop' },
    payees: payeesNamed('Rewe', 'Corner shop'),
  },
  play: async ({ canvas, canvasElement }) => {
    const payee = canvas.getByLabelText('Payee');
    await expect(payee).toHaveValue('Corner shop');
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining(existing),
    );
    await expect(icon(canvasElement)).toBeVisible();
  },
});

export const NewPayee = meta.story({
  args: { payees: payeesNamed('Rewe') },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.type(payee, 'Rewee');

    await expect(canvas.getByRole('status')).toHaveTextContent(isNew);
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining(isNew),
    );
    await expect(icon(canvasElement)).toBeVisible();

    await userEvent.clear(payee);
    await userEvent.type(payee, '  ');
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await expect(icon(canvasElement)).toBeNull();
  },
});

/** What the text connects to follows each change, with an icon of its own that only the text explains. */
export const EachState = meta.story({
  args: { payees: payeesNamed('Rewe') },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    const icons = new Set<string | undefined>();
    const states = [
      ['visa', 'Goes to “Visa”.'],
      [' rEWE ', existing],
      ['Bakery', isNew],
    ];
    for (const [text, hint] of states) {
      await userEvent.clear(payee);
      await userEvent.type(payee, text);
      await expect(status).toHaveTextContent(hint);
      await expect(icon(canvasElement)).toHaveAttribute('aria-hidden', 'true');
      icons.add(icon(canvasElement)?.innerHTML);
    }
    await expect(icons.size).toBe(3);
  },
});

/** The saved payee is gone, and so its text is a new one. */
export const Rejected = meta.story({
  args: {
    initial: { id: 'payee Corner shop', name: 'Corner shop' },
    payees: payeesNamed('Rewe'),
    errors: [{ reason: 'unknownPayee', payeeId: 'payee Corner shop' }],
  },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await expect(canvas.getByRole('alert')).toBeVisible();
    await expect(payee).toBeInvalid();
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining("This payee doesn't exist any more."),
    );
    await expect(canvas.getByRole('status')).toHaveTextContent(isNew);

    await userEvent.click(payee);
    await userEvent.click(canvas.getByRole('option', { name: 'Rewe' }));
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(payee).toBeValid();
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
  },
});

export const InGerman = meta.story({
  args: { payees: payeesNamed('Rewe') },
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'de', sharedTranslations)],
    }),
  ],
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Zahlungspartner');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'rewe');
    await expect(status).toHaveTextContent(
      'Diesen Zahlungspartner gibt es schon.',
    );
    await userEvent.type(payee, 'e');
    await expect(status).toHaveTextContent(
      'Das ist ein neuer Zahlungspartner.',
    );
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
  args: {
    payees: payeesNamed(...recent, 'Farm', 'Florist', 'Gym', 'Landlord'),
  },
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
    await expect(canvas.getByRole('status')).toHaveTextContent(existing);
  },
});

/** Also in an Account that has no others to transfer to. */
export const OnlyPayees = meta.story({
  args: { accounts: [], payees: payeesNamed(...recent) },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveAccessibleDescription(/^Optional\.\s*$/);
    await userEvent.click(payee);
    await expect(groups(canvas)).toEqual([['Payees', ...recent]]);
    await expect(separators(canvas)).toBe(0);
  },
});

/** It can't tell whether a payee is new, but still recognises an Account. */
export const PayeesNotLoaded = meta.story({
  args: { payees: null },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    await userEvent.click(payee);
    await expect(groups(canvas)).toEqual([
      ['Your Accounts', 'Savings', 'Visa'],
    ]);
    await userEvent.type(payee, 'Rewe');
    await expect(payee).toHaveValue('Rewe');
    await expect(canvas.queryByRole('listbox')).toBeNull();
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await expect(icon(canvasElement)).toBeNull();

    await userEvent.clear(payee);
    await userEvent.type(payee, 'Visa');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Goes to “Visa”.',
    );
    await expect(icon(canvasElement)).toBeVisible();
  },
});

/** Typing the name means the Account, but the payee can be picked. */
export const PayeeNamedLikeAnAccount = meta.story({
  args: { payees: payeesNamed(...recent) },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'savings');
    await expect(groups(canvas)).toEqual([
      ['Your Accounts', 'Savings'],
      ['Payees', 'Savings'],
    ]);
    await expect(status).toHaveTextContent('Goes to “Savings”.');

    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Payees' })).getByRole(
        'option',
        { name: 'Savings' },
      ),
    );
    await expect(payee).toHaveValue('Savings');
    await expect(status).toHaveTextContent(existing);
    await expect(status).not.toHaveTextContent('Goes to');
  },
});

export const PayeeByKeyboard = meta.story({
  args: { payees: payeesNamed(...recent) },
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
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Goes to “Visa”.',
    );
  },
});

/** The same as picking it, whatever the case, and announced while the suggestions are still open. */
export const TypedAccount = meta.story({
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, 'savings');

    await expect(status).toHaveTextContent('Goes to “Savings”.');
    const suggestions = canvas.getByRole('listbox').getBoundingClientRect();
    await expect(suggestions.top).toBeGreaterThanOrEqual(
      status.getBoundingClientRect().bottom,
    );

    await userEvent.type(payee, ' bank');
    await expect(status).toHaveTextContent(isNew);
    await expect(status).not.toHaveTextContent('Goes to');
  },
});

/** The form's hint is announced like the field's own texts, and describes the field. */
export const SavedAccount = meta.story({
  args: { saved: savings, payees: payeesNamed('Rewe') },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await expect(payee).toHaveValue('Savings');
    await expect(status).toHaveTextContent(/^Goes to “Savings”\.$/);
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining('Goes to “Savings”.'),
    );

    await userEvent.clear(payee);
    await expect(status).toBeEmptyDOMElement();
  },
});
