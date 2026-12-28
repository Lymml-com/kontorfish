import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { accountsTranslations } from '../translations/accounts.translations';
import { AccountForm } from './account-form';

const meta = preview.meta({
  title: 'Accounts/AccountForm',
  component: AccountForm,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          accountsTranslations,
        ),
      ],
    }),
  ],
  args: {
    errors: [],
    format: {
      numbers: 'commaPoint',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    saving: false,
    submitted: fn(),
  },
});

const optionsOf = (select: HTMLElement) =>
  [...(select as HTMLSelectElement).options].map(({ text }) => text);

export const New = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const type = canvas.getByLabelText('Type');
    await expect(optionsOf(type)).toEqual([
      'Checking',
      'Savings',
      'Credit card',
      'Cash',
      'Other',
    ]);
    await expect(optionsOf(canvas.getByLabelText('Currency'))).toEqual(['EUR']);

    await expect(canvas.queryByText(/different day/)).toBeNull();

    await userEvent.type(canvas.getByLabelText('Name'), 'Visa');
    await userEvent.selectOptions(type, 'Credit card');
    await userEvent.type(
      canvas.getByLabelText('Starting balance'),
      '-1,212.50',
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'Visa',
      type: 'creditCard',
      currency: 'EUR',
      startingBalance: -121250,
    });
  },
});

export const WithoutStartingBalance = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startingBalance: null }),
    );
  },
});

/** The User can still create the Account. */
export const OnOtherDayThanDevice = meta.story({
  args: { timeZoneOnOtherDay: 'America/Argentina/Buenos_Aires' },
  play: async ({ args, canvas, userEvent }) => {
    const startingBalance = canvas.getByLabelText('Starting balance');
    await expect(startingBalance).toHaveAccessibleDescription(
      /^Optional\. .+ Counts from today in Buenos Aires\. On your device, it's a different day\.$/,
    );

    await userEvent.type(startingBalance, '5');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startingBalance: 500 }),
    );
  },
});

/** An amount that can't be read is never submitted. */
export const InvalidStartingBalance = meta.story({
  args: { errors: [{ reason: 'invalidInput', code: 'name.missing' }] },
  play: async ({ args, canvas, userEvent }) => {
    const startingBalance = canvas.getByLabelText('Starting balance');
    const submit = canvas.getByRole('button', { name: 'Create Account' });
    for (const [text, error] of [
      ['abc', 'Enter the starting balance as a number like 1,234.56.'],
      [
        '1.234',
        'The starting balance can have at most 2 decimal places. Enter it like 1,234.56.',
      ],
      ['99999999999999999', 'The starting balance is too large.'],
    ]) {
      await userEvent.clear(startingBalance);
      await userEvent.type(startingBalance, text);
      await userEvent.click(submit);
      await expect(canvas.getByRole('alert').textContent?.trim()).toBe(error);
    }
    await expect(args.submitted).not.toHaveBeenCalled();

    await userEvent.clear(startingBalance);
    await userEvent.click(submit);
    await expect(args.submitted).toHaveBeenCalledOnce();
    await expect(canvas.getByRole('alert')).toHaveTextContent('Enter a name.');
  },
});

/** In English with German numbers: the hint, what is typed, and every amount in a message. */
export const OtherNumberFormat = meta.story({
  args: {
    format: {
      numbers: 'pointComma',
      currencyPosition: 'before',
      currencyDisplay: 'symbol',
    },
    errors: [
      {
        reason: 'invalidInput',
        code: 'startingBalance.tooLarge',
        params: { max: 1_000_000_000_000, currency: 'EUR' },
      },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    const startingBalance = canvas.getByLabelText('Starting balance');
    const submit = canvas.getByRole('button', { name: 'Create Account' });
    await expect(startingBalance).toHaveAccessibleDescription(
      /for example 1\.234,56,/,
    );
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'can be at most € 10.000.000.000,00, positive',
    );

    await userEvent.type(startingBalance, '12.50');
    await userEvent.click(submit);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Enter the starting balance as a number like 1.234,56.',
    );
    await expect(args.submitted).not.toHaveBeenCalled();

    await userEvent.clear(startingBalance);
    await userEvent.type(startingBalance, '1.234');
    await userEvent.click(submit);
    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startingBalance: 123400 }),
    );
  },
});

export const Edit = meta.story({
  args: { account: { name: 'Visa', type: 'creditCard', currency: 'EUR' } },
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByLabelText('Name');
    const type = canvas.getByLabelText('Type');
    await expect(name).toHaveValue('Visa');
    await expect(type).toHaveValue('creditCard');
    await expect(canvas.getByLabelText('Currency')).toBeDisabled();
    await expect(canvas.queryByLabelText('Starting balance')).toBeNull();

    await userEvent.clear(name);
    await userEvent.type(name, 'PayPal');
    await userEvent.selectOptions(type, 'Other');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'PayPal',
      type: 'other',
      currency: 'EUR',
      startingBalance: null,
    });
  },
});

export const Missing = meta.story({
  args: {
    account: { name: 'Visa', type: 'creditCard', currency: 'EUR' },
    errors: [{ reason: 'missing' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "this Account doesn't exist any more",
    );
  },
});

export const Outdated = meta.story({
  args: {
    account: { name: 'Visa', type: 'creditCard', currency: 'EUR' },
    errors: [{ reason: 'outdated' }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This Account has been changed in the meantime',
    );
  },
});

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ args, canvas, userEvent }) => {
    const create = canvas.getByRole('button', { name: 'Create Account' });
    await expect(create).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(create);

    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

/** What the API rejects, with the values it sends for the messages. */
export const Rejected = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'name.missing', params: {} },
      { reason: 'invalidInput', code: 'name.tooLong', params: { max: 100 } },
      {
        reason: 'invalidInput',
        code: 'currency.unsupported',
        params: { supported: ['EUR', 'CHF'] },
      },
      {
        reason: 'invalidInput',
        code: 'startingBalance.tooLarge',
        params: { max: 1_000_000_000_000, currency: 'JPY' },
      },
      { reason: 'invalidInput', code: 'timeZone.unknown', params: {} },
    ],
  },
  play: async ({ canvas }) => {
    const messages = canvas.getAllByRole('listitem');
    await expect(
      messages.map((item) => item.textContent?.trim().replace(/\s/g, ' ')),
    ).toEqual([
      'Enter a name.',
      'The name can have at most 100 characters.',
      'Choose one of these currencies: EUR, CHF.',
      'The starting balance can be at most ¥ 1,000,000,000,000, positive or negative.',
      "Kontorfish doesn't know your time zone. Choose another one in your Preferences.",
    ]);
    await expect(
      canvas.getByRole('button', { name: 'Create Account' }),
    ).toBeEnabled();
  },
});

/** The User can correct the name and try again. */
export const NameTaken = meta.story({
  args: {
    account: { name: 'Visa', type: 'creditCard', currency: 'EUR' },
    errors: [{ reason: 'invalidInput', code: 'name.taken', params: {} }],
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert').textContent?.trim()).toBe(
      'Another Account already has this name. Choose a different one.',
    );

    await userEvent.type(canvas.getByLabelText('Name'), ' 2');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: 'Visa 2' }),
    );
  },
});

/**
 * Codes this version doesn't know, a malformed request, for which the API sends none, and a limit without a currency,
 * because the request had none.
 */
export const RejectedForUnknownReasons = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'name.profane', params: { word: '?' } },
      { reason: 'invalidInput', code: 'constructor', params: {} },
      { reason: 'invalidInput' },
      {
        reason: 'invalidInput',
        code: 'startingBalance.tooLarge',
        params: { max: 1_000_000_000_000, currency: null },
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert').textContent?.trim()).toBe(
      'Kontorfish rejected your input. Check it and try again.',
    );
  },
});
