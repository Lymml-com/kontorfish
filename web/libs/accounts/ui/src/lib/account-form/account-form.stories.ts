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
  args: { errors: [], saving: false, submitted: fn() },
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

    await userEvent.type(canvas.getByLabelText('Name'), 'Visa');
    await userEvent.selectOptions(type, 'Credit card');
    await userEvent.type(canvas.getByLabelText('Starting balance'), '-12,50');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'Visa',
      type: 'creditCard',
      currency: 'EUR',
      startingBalance: -1250,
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

/** An amount that can't be read is never submitted. */
export const InvalidStartingBalance = meta.story({
  args: { errors: [{ reason: 'explained', explanation: 'Enter a name.' }] },
  play: async ({ args, canvas, userEvent }) => {
    const startingBalance = canvas.getByLabelText('Starting balance');
    const submit = canvas.getByRole('button', { name: 'Create Account' });
    for (const [text, error] of [
      [
        'abc',
        'Enter the starting balance as a number without thousands separators.',
      ],
      [
        '1,234',
        'The starting balance can have at most 2 decimal places. Leave out thousands separators.',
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

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Create Account' }),
    ).toBeDisabled();
  },
});

export const Rejected = meta.story({
  args: { errors: [{ reason: 'explained', explanation: 'Enter a name.' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Enter a name.');
    await expect(
      canvas.getByRole('button', { name: 'Create Account' }),
    ).toBeEnabled();
  },
});
