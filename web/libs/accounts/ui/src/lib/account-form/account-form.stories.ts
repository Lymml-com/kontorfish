import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { AccountForm } from './account-form';

const meta = preview.meta({
  title: 'Accounts/AccountForm',
  component: AccountForm,
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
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
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'Visa',
      type: 'creditCard',
      currency: 'EUR',
    });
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

    await userEvent.clear(name);
    await userEvent.type(name, 'PayPal');
    await userEvent.selectOptions(type, 'Other');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      name: 'PayPal',
      type: 'other',
      currency: 'EUR',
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
  args: { errors: ['Enter a name.'] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Enter a name.');
    await expect(
      canvas.getByRole('button', { name: 'Create Account' }),
    ).toBeEnabled();
  },
});
