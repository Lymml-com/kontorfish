import preview from '#storybook/preview';
import { provideTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { authenticationTranslations } from '../translations/authentication.translations';
import { CredentialsForm } from './credentials-form';

const meta = preview.meta({
  title: 'Authentication/CredentialsForm',
  component: CredentialsForm,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', authenticationTranslations)],
    }),
  ],
  args: { action: 'signIn', errors: [], submitting: false, submitted: fn() },
});

export const SignIn = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const email = canvas.getByLabelText('Email address');
    const password = canvas.getByLabelText('Password');
    // What password managers look for.
    await expect(email).toHaveAttribute('autocomplete', 'username');
    await expect(password).toHaveAttribute('autocomplete', 'current-password');

    await userEvent.type(email, 'first@example.com');
    await userEvent.click(password);
    await userEvent.paste('correct horse battery staple');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: 'correct horse battery staple',
    });
  },
});

export const SignUp = meta.story({
  args: { action: 'signUp' },
  play: async ({ args, canvas, userEvent }) => {
    const password = canvas.getByLabelText('Password');
    await expect(password).toHaveAttribute('autocomplete', 'new-password');
    await expect(password).toHaveAccessibleDescription(/15 to 128 characters/);

    await userEvent.type(
      canvas.getByLabelText('Email address'),
      'first@example.com',
    );
    await userEvent.click(password);
    await userEvent.paste('correct horse battery staple');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign up' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: 'correct horse battery staple',
    });
  },
});

export const Submitting = meta.story({
  args: { submitting: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Sign in' }),
    ).toBeDisabled();
  },
});

export const Rejected = meta.story({
  args: { errors: [{ reason: 'wrongCredentials' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'The email address or password is wrong.',
    );
    await expect(canvas.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  },
});
