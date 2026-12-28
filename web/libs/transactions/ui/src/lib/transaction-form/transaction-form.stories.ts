import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { transactionsTranslations } from '../translations/transactions.translations';
import { TransactionForm } from './transaction-form';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', currency: 'EUR' };
const yen = { id: '3', name: 'Yen', currency: 'JPY' };

const suggested = (canvas: { getByRole: (role: string) => HTMLElement }) =>
  within(canvas.getByRole('listbox'))
    .getAllByRole('option')
    .map((option) => option.textContent?.trim());

/** What is submitted for an expense or income, as opposed to a transfer. */
const withoutOtherAccount = expect.not.objectContaining({
  otherAccountId: expect.anything(),
});

const meta = preview.meta({
  title: 'Transactions/TransactionForm',
  component: TransactionForm,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    }),
  ],
  args: {
    accounts: [visa, wallet],
    accountId: wallet.id,
    today: '2026-12-31',
    errors: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    dateFormat: 'dayMonthYearPoint',
    saving: false,
    returnTo: '/accounts/1',
    submitted: fn(),
    deleted: fn(),
  },
});

export const Expense = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Date')).toHaveValue('2026-12-31');
    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveAccessibleDescription(
      'In EUR, without a sign, for example 1,234.56.',
    );

    await userEvent.type(amount, '1,212.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Rent');
    await userEvent.type(canvas.getByLabelText('Payee'), 'Landlord');
    await userEvent.type(canvas.getByLabelText('Description'), 'December');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: -121250,
      date: '2026-12-31',
      title: 'Rent',
      payeeName: 'Landlord',
      description: 'December',
    });
    await expect(
      canvas.queryByRole('button', { name: 'Delete transaction' }),
    ).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
  },
});

export const Income = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.type(canvas.getByLabelText('Amount'), '3000');
    const date = canvas.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-01');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ amount: 300000, date: '2026-12-01' }),
    );
  },
});

/** Amounts are read in the currency of the chosen Account, and nothing that was entered is lost by choosing another. */
export const OtherAccount = meta.story({
  args: { accounts: [visa, wallet, yen], accountId: undefined },
  play: async ({ args, canvas, userEvent }) => {
    const account = canvas.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Visa');
    await expect(
      [...account.querySelectorAll('option')].map((option) => option.text),
    ).toEqual(['Visa', 'Wallet', 'Yen']);
    const amount = canvas.getByLabelText('Amount');
    await userEvent.type(amount, '500');
    await userEvent.type(canvas.getByLabelText('Title'), 'Tea');

    await userEvent.selectOptions(account, 'Yen');
    await expect(amount).toHaveAccessibleDescription(
      'In JPY, without a sign, for example 123,456.',
    );
    await expect(canvas.getByLabelText('Title')).toHaveValue('Tea');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ accountId: '3', amount: -500, title: 'Tea' }),
    );
  },
});

/** Everything goes to the API, which says what is wrong. */
export const LeftEmpty = meta.story({
  args: { today: null },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: null,
      date: null,
      title: '',
      description: '',
    });
  },
});

/** The API gets no amount and reports it as missing, along with everything else. The form knows better why. */
export const UnreadableAmount = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'amount.missing', params: {} },
      { reason: 'invalidInput', code: 'title.missing', params: {} },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    const amount = canvas.getByLabelText('Amount');
    for (const [text, message] of [
      ['abc', 'Enter the amount as a number like 1,234.56.'],
      [
        '-5',
        'Enter the amount without a sign, and choose whether it is an expense or income.',
      ],
      [
        '1.234',
        'The amount can have at most 2 decimal places. Enter it like 1,234.56.',
      ],
      ['99999999999999999', 'The amount is too large.'],
      [' ', 'Enter an amount.'],
    ]) {
      await userEvent.clear(amount);
      await userEvent.type(amount, text);
      await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

      await expect(args.submitted).toHaveBeenLastCalledWith(
        expect.objectContaining({ amount: null }),
      );
      await expect(
        canvas.getAllByRole('listitem').map((item) => item.textContent?.trim()),
      ).toEqual([message, 'Enter a title.']);
    }
  },
});

const savings = { id: '4', name: 'Savings', currency: 'EUR' };

/** Only the other Accounts in the same currency are suggested, and picking one makes a transfer. */
export const Transfer = meta.story({
  args: { accounts: [savings, visa, wallet, yen] },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveAccessibleDescription(
      /^Optional\. For a transfer, type or pick one of your Accounts\.\s*$/,
    );
    await expect(payee).toHaveAttribute('aria-expanded', 'false');
    await userEvent.type(canvas.getByLabelText('Amount'), '200');
    await userEvent.type(canvas.getByLabelText('Title'), 'Savings plan');
    await userEvent.click(payee);
    await expect(suggested(canvas)).toEqual(['Savings', 'Visa']);

    await userEvent.type(payee, 'SAV');
    await expect(suggested(canvas)).toEqual(['Savings']);
    await userEvent.click(
      within(canvas.getByRole('listbox')).getByRole('option', {
        name: 'Savings',
      }),
    );

    await expect(payee).toHaveValue('Savings');
    await expect(payee).toHaveFocus();
    await expect(canvas.queryByRole('listbox')).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Kontorfish also adds a transaction with the opposite amount to “Savings”.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: -20000,
      date: '2026-12-31',
      title: 'Savings plan',
      otherAccountId: '4',
      description: '',
    });
  },
});

export const TransferByKeyboard = meta.story({
  args: { accounts: [savings, visa, wallet] },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    const active = () =>
      canvas
        .getAllByRole('option')
        .find(({ id }) => id === payee.getAttribute('aria-activedescendant'))
        ?.textContent?.trim();
    payee.focus();
    await expect(canvas.queryByRole('listbox')).toBeNull();

    await userEvent.keyboard('{ArrowDown}');
    await expect(payee).toHaveAttribute('aria-expanded', 'true');
    await expect(active()).toBe('Savings');
    await expect(
      within(canvas.getByRole('listbox')).getByRole('option', {
        name: 'Savings',
        selected: true,
      }),
    ).toBeVisible();
    await userEvent.keyboard('{ArrowUp}');
    await expect(active()).toBe('Visa');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await expect(active()).toBe('Visa');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('listbox')).toBeNull();
    await expect(payee).not.toHaveAttribute('aria-activedescendant');

    await userEvent.keyboard('vis{ArrowDown}{Enter}');
    await expect(payee).toHaveValue('Visa');
    await expect(args.submitted).not.toHaveBeenCalled();

    // With nothing to pick, Enter submits as in every other field.
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ otherAccountId: '2' }),
    );
  },
});

/** Typing the name of an Account does the same as picking it, until the User types on. */
export const TransferByTyping = meta.story({
  args: { accounts: [savings, visa, wallet] },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.type(payee, ' savings');
    await expect(status).toHaveTextContent(
      'Kontorfish also adds a transaction with the opposite amount to “Savings”.',
    );
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ otherAccountId: '4' }),
    );

    await userEvent.type(payee, ' bank');
    await expect(status).toBeEmptyDOMElement();
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ payeeName: ' savings bank' }),
    );
    await expect(args.submitted).toHaveBeenLastCalledWith(withoutOtherAccount);
  },
});

/** A picked payee is saved as one, even if an Account has its name, and stays one when something else is edited. */
export const PayeeNamedLikeAnAccount = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    payees: [
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-savings', name: 'Savings' },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Payees' })).getByRole(
        'option',
        { name: 'Savings' },
      ),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payeeId: 'p-savings' }),
    );
    await expect(args.submitted).toHaveBeenCalledWith(withoutOtherAccount);
  },
});

export const EditedPayeeNamedLikeAnAccount = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    payees: [{ id: 'p-savings', name: 'Savings' }],
    transaction: {
      amount: -500,
      date: '2026-12-01',
      title: 'Tea',
      payee: { id: 'p-savings', name: 'Savings' },
      description: null,
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      /^This payee already exists\.$/,
    );
    await userEvent.type(canvas.getByLabelText('Title'), ' and cake');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Tea and cake', payeeId: 'p-savings' }),
    );
    await expect(args.submitted).toHaveBeenCalledWith(withoutOtherAccount);
  },
});

/** Choosing another Account keeps the one entered instead of a payee, unless it is the same or in another currency. */
export const TransferFromAnotherAccount = meta.story({
  args: { accounts: [savings, visa, wallet, yen] },
  play: async ({ args, canvas, userEvent }) => {
    const account = canvas.getByLabelText('Account');
    const payee = canvas.getByLabelText('Payee');
    const save = canvas.getByRole('button', { name: 'Save' });
    const pickSavings = async () => {
      await userEvent.click(payee);
      await userEvent.click(
        within(canvas.getByRole('listbox')).getByRole('option', {
          name: 'Savings',
        }),
      );
    };
    await pickSavings();
    await userEvent.selectOptions(account, 'Visa');
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: '2', otherAccountId: '4' }),
    );

    await userEvent.selectOptions(account, 'Savings');
    await waitFor(() => expect(payee).toHaveValue(''));
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();

    await userEvent.selectOptions(account, 'Wallet');
    await userEvent.type(payee, 'savings');
    await userEvent.selectOptions(account, 'Yen');
    await waitFor(() => expect(payee).toHaveValue(''));
    // Nothing to pick, but what is entered stays.
    await userEvent.type(payee, 'Shop');
    await expect(payee).not.toHaveAttribute('role');
    await userEvent.selectOptions(account, 'Wallet');
    await expect(payee).toHaveValue('Shop');
  },
});

/** What the API rejects, with the values it sends for the messages in the User's formats. */
export const Rejected = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'account.unknown', params: {} },
      { reason: 'invalidInput', code: 'account.otherWorkspace', params: {} },
      { reason: 'invalidInput', code: 'account.otherCurrency', params: {} },
      { reason: 'invalidInput', code: 'otherAccount.same', params: {} },
      { reason: 'invalidInput', code: 'otherAccount.unknown', params: {} },
      {
        reason: 'invalidInput',
        code: 'otherAccount.otherWorkspace',
        params: {},
      },
      {
        reason: 'invalidInput',
        code: 'otherAccount.otherCurrency',
        params: {},
      },
      { reason: 'invalidInput', code: 'payee.withOtherAccount', params: {} },
      { reason: 'invalidInput', code: 'payee.idAndName', params: {} },
      { reason: 'invalidInput', code: 'amount.zero', params: {} },
      {
        reason: 'invalidInput',
        code: 'amount.tooLarge',
        params: { max: 1_000_000_000_000, currency: 'EUR' },
      },
      { reason: 'invalidInput', code: 'date.missing', params: {} },
      {
        reason: 'invalidInput',
        code: 'date.tooEarly',
        params: { min: '1900-01-01' },
      },
      {
        reason: 'invalidInput',
        code: 'date.tooLate',
        params: { max: '2026-12-31' },
      },
      { reason: 'invalidInput', code: 'title.tooLong', params: { max: 100 } },
      { reason: 'invalidInput', code: 'payee.tooLong', params: { max: 100 } },
      {
        reason: 'invalidInput',
        code: 'description.tooLong',
        params: { max: 5000 },
      },
      { reason: 'invalidInput', code: 'timeZone.unknown', params: {} },
      { reason: 'invalidInput' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('listitem')
        .map((item) => item.textContent?.trim().replace(/\s/g, ' ')),
    ).toEqual([
      "This Account doesn't exist any more. Choose another one.",
      'This Account is in another Workspace. Choose another one.',
      'This Account has another currency. Choose another one.',
      'A transfer needs two different Accounts. Pick another one.',
      "The Account you picked doesn't exist any more. Pick another one.",
      'The Account you picked is in another Workspace. Pick another one.',
      'The Account you picked has another currency. Pick another one.',
      'Enter a payee or pick an Account, not both.',
      'Enter the payee only once.',
      "The amount can't be 0.",
      'The amount can be at most € 10,000,000,000.00.',
      'Enter a date.',
      "The date can't be before 01.01.1900.",
      "The date can't be after 31.12.2026.",
      'The title can have at most 100 characters.',
      'The payee can have at most 100 characters.',
      'The description can have at most 5000 characters.',
      "Kontorfish doesn't know your time zone. Choose another one in your Preferences.",
      'Kontorfish rejected your input. Check it and try again.',
    ]);
  },
});

const enteredGroceries = {
  amount: -123450,
  date: '2026-12-01',
  title: 'Groceries',
  description: 'Bread\nand cheese',
};
const groceries = {
  ...enteredGroceries,
  payee: { id: 'p-corner-shop', name: 'Corner shop' },
};

export const Edit = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByText(/recurring/)).toBeNull();
    await expect(
      canvas.getByRole('heading', { name: 'Edit transaction' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Expense')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('1,234.50');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith({
      accountId: '1',
      ...enteredGroceries,
      payeeId: 'p-corner-shop',
    });

    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.clear(canvas.getByLabelText('Description'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith({
      ...enteredGroceries,
      payeeId: 'p-corner-shop',
      accountId: '1',
      amount: 123450,
      description: '',
    });
  },
});

export const MoveToAnotherAccount = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByLabelText('Account'), 'Visa');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      payeeId: 'p-corner-shop',
      accountId: '2',
    });
  },
});

/** Its name has changed since the transaction was loaded, and the form still refers to the same payee. */
export const EditAfterPayeeWasRenamed = meta.story({
  args: {
    transaction: groceries,
    payees: [{ id: 'p-corner-shop', name: 'Corner store' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This payee already exists.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
      payeeId: 'p-corner-shop',
    });
  },
});

const missingPayee = {
  // Loaded again after the payee was rejected.
  payees: [{ id: 'p-rewe', name: 'Rewe' }],
  transaction: groceries,
  errors: [
    { reason: 'invalidInput' as const, code: 'payee.unknown', params: {} },
  ],
};

/** The message is at the field, and saving again adds the payee as a new one. */
export const PayeeIsGone = meta.story({
  args: missingPayee,
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const message =
      "This payee doesn't exist any more. Pick another one, or save again to add it as a new one.";
    await expect(canvas.getByRole('alert')).toHaveTextContent(message);
    await expect(payee).toBeInvalid();
    await expect(payee).toHaveAccessibleDescription(
      expect.stringContaining(message),
    );
    await expect(payee).toHaveValue('Corner shop');
    await expect(canvas.getByLabelText('Title')).toHaveValue('Groceries');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'This is a new payee.',
    );
    await expect(canvas.queryByRole('listitem')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
      payeeName: 'Corner shop',
    });
  },
});

export const PayeeIsGoneInGerman = meta.story({
  args: missingPayee,
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'de',
          sharedTranslations,
          transactionsTranslations,
        ),
      ],
    }),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Diesen Zahlungspartner gibt es nicht mehr. Wähle einen anderen aus, oder speichere noch einmal, um ihn neu anzulegen.',
    );
  },
});

/** Picking an Account replaces the saved payee, and what is entered is saved with it. */
export const TurnIntoTransfer = meta.story({
  args: { accounts: [savings, visa, wallet], transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await expect(payee).toHaveValue('Corner shop');
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await userEvent.click(payee);
    // The saved payee doesn't narrow them down.
    await expect(suggested(canvas)).toEqual(['Savings', 'Visa']);
    await userEvent.click(
      within(canvas.getByRole('listbox')).getByRole('option', {
        name: 'Savings',
      }),
    );

    await expect(payee).toHaveValue('Savings');
    await expect(screen.queryByRole('dialog')).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Kontorfish also adds a transaction with the opposite amount to “Savings”.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
      otherAccountId: '4',
    });
  },
});

export const TurnIntoTransferByKeyboard = meta.story({
  args: { accounts: [savings, visa, wallet], transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    const payee = canvas.getByRole('combobox', { name: 'Payee' });
    await userEvent.clear(payee);
    await userEvent.keyboard('sav{ArrowDown}{Enter}');
    await expect(payee).toHaveValue('Savings');

    // Without a payee again, it stays an expense.
    await userEvent.clear(payee);
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
    await userEvent.keyboard('{Enter}');
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
    });
  },
});

/** A payee that was saved with the name of an Account stays one when something else is edited. */
export const EditPayeeLikeAnAccount = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    transaction: { ...groceries, payee: { id: 'p-savings', name: 'Savings' } },
  },
  play: async ({ args, canvas, userEvent }) => {
    const title = canvas.getByLabelText('Title');
    const payee = canvas.getByLabelText('Payee');
    await userEvent.type(title, ' for two');
    await userEvent.click(payee);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
      title: 'Groceries for two',
      payeeId: 'p-savings',
    });
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();

    await userEvent.clear(payee);
    await userEvent.type(payee, 'Savings');
    await expect(canvas.getByRole('status')).toHaveTextContent('“Savings”');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ otherAccountId: '4' }),
    );
  },
});

const toSavings = {
  amount: -20000,
  date: '2026-12-01',
  title: 'Savings plan',
  payee: null,
  otherAccount: savings,
  description: null,
};

const pickAccount = async (
  canvas: Pick<ReturnType<typeof within>, 'getByLabelText' | 'getByRole'>,
  userEvent: { click: (element: Element) => Promise<void> },
  name: string,
) => {
  await userEvent.click(canvas.getByLabelText('Payee'));
  await userEvent.click(
    within(canvas.getByRole('listbox')).getByRole('option', { name }),
  );
};

/** The other side of a transfer that a recurring transaction created in "Savings". */
export const TransferFromRecurringTransaction = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    transaction: { ...toSavings, amount: 20000 },
    recurringTransaction: { id: 'x', title: 'Monthly savings' },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit transfer' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Monthly savings' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x\/edit$/),
    );
  },
});

export const EditTransfer = meta.story({
  args: { accounts: [savings, visa, wallet], transaction: toSavings },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Edit transfer' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');
    await expect(canvas.getByLabelText('Payee')).toHaveValue('Savings');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'also changes the transaction in “Savings”.',
    );

    const amount = canvas.getByLabelText('Amount');
    await expect(amount).toHaveValue('200.00');
    await userEvent.clear(amount);
    await userEvent.type(amount, '250');
    await userEvent.click(canvas.getByLabelText('Income'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      accountId: '1',
      amount: 25000,
      date: '2026-12-01',
      title: 'Savings plan',
      otherAccountId: '4',
      description: '',
    });
  },
});

/** Both sides can be moved, but never into the same Account. */
export const MoveTransfer = meta.story({
  args: { accounts: [savings, visa, wallet, yen], transaction: toSavings },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    const account = canvas.getByLabelText('Account');
    await userEvent.click(canvas.getByLabelText('Payee'));
    await expect(suggested(canvas)).toEqual(['Savings', 'Visa']);
    await pickAccount(canvas, userEvent, 'Visa');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'the transaction in “Savings” moves to “Visa” and keeps its date, title and description.',
    );
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: '1', otherAccountId: '2' }),
    );

    await userEvent.selectOptions(account, 'Savings');
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: '4', otherAccountId: '2' }),
    );

    await userEvent.selectOptions(account, 'Visa');
    await waitFor(() => expect(canvas.getByLabelText('Payee')).toHaveValue(''));
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'deletes the transaction in “Savings”.',
    );
    await pickAccount(canvas, userEvent, 'Wallet');
    await userEvent.click(save);
    await expect(args.submitted).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: '2', otherAccountId: '1' }),
    );
  },
});

/** The hint follows what is typed, like what is picked. */
export const MoveTransferByTyping = meta.story({
  args: { accounts: [savings, visa, wallet], transaction: toSavings },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'visa');
    await expect(status).toHaveTextContent(
      'the transaction in “Savings” moves to “Visa”',
    );

    await userEvent.clear(payee);
    await userEvent.type(payee, 'savings');
    await expect(status).toHaveTextContent(
      'also changes the transaction in “Savings”',
    );
  },
});

/** Next to what the saved transfer loses, it says whether the payee exists. */
export const EndTransfer = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    payees: [{ id: 'p-rewe', name: 'Rewe' }],
    transaction: toSavings,
  },
  play: async ({ canvas, userEvent }) => {
    const payee = canvas.getByLabelText('Payee');
    const status = canvas.getByRole('status');
    await userEvent.clear(payee);
    await expect(status).toHaveTextContent(
      /deletes the transaction in “Savings”\.$/,
    );

    await userEvent.type(payee, 'Bank');
    await expect(status).toHaveTextContent(
      'deletes the transaction in “Savings”',
    );
    await expect(status).toHaveTextContent('This is a new payee.');
  },
});

/** Without an Account, the other side is deleted, which the User has to confirm. */
export const ReplaceAccountWithPayee = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    transaction: toSavings,
    errors: [{ reason: 'deletesOtherSide', account: 'Savings' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    const payee = canvas.getByLabelText('Payee');
    await userEvent.clear(payee);
    await userEvent.type(payee, 'Bank');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'deletes the transaction in “Savings”.',
    );
    await userEvent.click(save);
    const entered = {
      accountId: '1',
      amount: -20000,
      date: '2026-12-01',
      title: 'Savings plan',
      payeeName: 'Bank',
      description: '',
    };
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(entered);
    await expect(
      await screen.findByRole('dialog', {
        name: 'Delete the transaction in “Savings”?',
      }),
    ).toHaveAccessibleDescription(
      "Without the other Account, this is no longer a transfer, so the transaction in “Savings” is deleted. This can't be undone.",
    );
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(payee).toHaveValue('Bank');
    await expect(args.submitted).toHaveBeenCalledOnce();

    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save and delete' }),
    );
    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith({
        ...entered,
        acceptOtherSideDeletion: true,
      }),
    );
  },
});

/** One confirmation for everything that the User has to accept. */
export const RemoveAccountBeforeStart = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    transaction: toSavings,
    errors: [
      { reason: 'deletesOtherSide', account: 'Savings' },
      { reason: 'beforeStart', start: '2026-12-05', account: 'Wallet' },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.clear(canvas.getByLabelText('Payee'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Delete the transaction in “Savings”?',
    });
    await expect(dialog).toHaveTextContent('“Wallet” starts on 05.12.2026.');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save and delete' }),
    );

    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith(
        expect.objectContaining({
          acceptOtherSideDeletion: true,
          acceptBeforeStart: true,
        }),
      ),
    );
  },
});

export const EditedTransferBeforeStart = meta.story({
  args: {
    accounts: [savings, visa, wallet],
    transaction: toSavings,
    errors: [{ reason: 'beforeStart', start: '2026-12-01', account: 'Wallet' }],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(
      await screen.findByRole('dialog', {
        name: 'Save it before the Account starts?',
      }),
    ).toHaveTextContent('“Wallet” starts on 01.12.2026.');
    await userEvent.click(screen.getByRole('button', { name: 'Save anyway' }));

    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith(
        expect.objectContaining({
          otherAccountId: '4',
          acceptBeforeStart: true,
        }),
      ),
    );
  },
});

/** What was entered stays, so that the User can copy it. */
export const OutdatedTransfer = meta.story({
  args: { transaction: toSavings, errors: [{ reason: 'outdated' }] },
  play: async ({ canvas, userEvent }) => {
    const title = canvas.getByLabelText('Title');
    await userEvent.type(title, ' 2026');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This transaction has been changed in the meantime',
    );
    await expect(title).toHaveValue('Savings plan 2026');
  },
});

/** The confirmation names both Accounts in the direction that was saved. */
export const DeleteTransfer = meta.story({
  args: { transaction: { ...toSavings, amount: 20000 } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Income')).toBeChecked();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete transfer' }),
    );
    await expect(
      await screen.findByRole('dialog', { name: 'Delete “Savings plan”?' }),
    ).toHaveAccessibleDescription(
      "This deletes the transaction in “Savings” and the one in “Wallet”. This can't be undone.",
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(args.deleted).toHaveBeenCalledOnce());
  },
});

/** The transaction can have another title than the recurring one by now. */
export const FromRecurringTransaction = meta.story({
  args: {
    transaction: groceries,
    recurringTransaction: { id: 'x', title: 'Weekly box' },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^\s*Created by the recurring transaction:/),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'Weekly box' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recurring-transactions\/x\/edit$/),
    );
    await expect(canvas.getByLabelText('Title')).toHaveValue('Groceries');
  },
});

export const EditIncome = meta.story({
  args: {
    transaction: { ...groceries, amount: 5, payee: null, description: null },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByLabelText('Income')).toBeChecked();
    await expect(canvas.getByLabelText('Amount')).toHaveValue('0.05');
    await expect(canvas.getByLabelText('Payee')).toHaveValue('');

    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      ...enteredGroceries,
      accountId: '1',
      amount: 5,
      description: '',
    });
  },
});

export const Delete = meta.story({
  args: { transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete transaction' });
    await userEvent.click(open);
    await expect(
      await screen.findByRole('dialog', { name: 'Delete “Groceries”?' }),
    ).toHaveAccessibleDescription("This can't be undone.");
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.deleted).not.toHaveBeenCalled();
    await expect(open).toHaveFocus();

    await userEvent.click(open);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() => expect(args.deleted).toHaveBeenCalledOnce());
    await expect(screen.queryByRole('dialog')).toBeNull();
    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

export const NotDeleted = meta.story({
  args: {
    transaction: groceries,
    errors: [{ reason: 'notDeleted' }, { reason: 'missing' }],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole('listitem').map((item) => item.textContent?.trim()),
    ).toEqual([
      "Your transaction couldn't be deleted. Check your connection and try again.",
      "Your changes couldn't be saved, because this transaction doesn't exist any more.",
    ]);
  },
});

export const Outdated = meta.story({
  args: { transaction: groceries, errors: [{ reason: 'outdated' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This transaction has been changed in the meantime',
    );
  },
});

export const MaybeDeleted = meta.story({
  args: { transaction: groceries, errors: [{ reason: 'maybeDeleted' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your transaction may have been deleted or not',
    );
  },
});

export const MaybeSaved = meta.story({
  args: { errors: [{ reason: 'maybeSaved' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'your transaction may have been saved or not',
    );
  },
});

export const Saving = meta.story({
  args: { saving: true, transaction: groceries },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(save);

    const open = canvas.getByRole('button', { name: 'Delete transaction' });
    await expect(open).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(open);

    await expect(args.submitted).not.toHaveBeenCalled();
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

export const BeforeStart = meta.story({
  args: { errors: [{ reason: 'beforeStart', start: '2026-12-01' }] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(screen.queryByRole('dialog')).toBeNull();
    const date = canvas.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-30');
    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    const save = canvas.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    const entered = {
      accountId: '1',
      amount: -350,
      date: '2026-11-30',
      title: 'Coffee',
      description: '',
    };
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(entered);
    await expect(
      await screen.findByRole('dialog', {
        name: 'Save it before the Account starts?',
      }),
    ).toHaveAccessibleDescription(
      'This Account starts on 01.12.2026. If its starting balance already includes this transaction, it counts twice. To avoid that, correct the starting balance.',
    );
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByLabelText('Title')).toHaveValue('Coffee');
    await expect(date).toHaveValue('2026-11-30');
    await expect(args.submitted).toHaveBeenCalledOnce();

    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save anyway' }),
    );

    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith({
        ...entered,
        acceptBeforeStart: true,
      }),
    );
    await expect(args.submitted).toHaveBeenCalledTimes(3);
    await expect(screen.queryByRole('dialog')).toBeNull();
  },
});

/** Either Account of a transfer can start later, so the warning says which. */
export const TransferBeforeStart = meta.story({
  args: {
    errors: [
      { reason: 'beforeStart', start: '2026-12-01', account: 'Wallet' },
      { reason: 'beforeStart', start: '2026-12-05', account: 'Visa' },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(
      within(canvas.getByRole('listbox')).getByRole('option', { name: 'Visa' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Save it before the Account starts?',
    });
    await expect(dialog).toHaveTextContent('“Wallet” starts on 01.12.2026.');
    await expect(dialog).toHaveTextContent('“Visa” starts on 05.12.2026.');
    await userEvent.click(screen.getByRole('button', { name: 'Save anyway' }));

    await waitFor(() =>
      expect(args.submitted).toHaveBeenLastCalledWith(
        expect.objectContaining({
          otherAccountId: '2',
          acceptBeforeStart: true,
        }),
      ),
    );
  },
});
