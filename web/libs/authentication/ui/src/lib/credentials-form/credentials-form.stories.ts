import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { authenticationTranslations } from '../translations/authentication.translations';
import { CredentialsForm } from './credentials-form';

const meta = preview.meta({
  title: 'Authentication/CredentialsForm',
  component: CredentialsForm,
  decorators: [
    applicationConfig({
      providers: [
        provideTranslations(
          () => 'en',
          sharedTranslations,
          authenticationTranslations,
        ),
      ],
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
  play: async ({ args, canvas, userEvent }) => {
    const signIn = canvas.getByRole('button', { name: 'Sign in' });
    await expect(signIn).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(signIn);

    await expect(args.submitted).not.toHaveBeenCalled();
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

export const SignUpRejected = meta.story({
  args: {
    action: 'signUp',
    errors: [
      { reason: 'invalidInput', code: 'InvalidEmail', params: {} },
      { reason: 'invalidInput', code: 'EmailTooLong', params: { max: 256 } },
      { reason: 'invalidInput', code: 'PasswordTooShort', params: { min: 15 } },
      { reason: 'invalidInput', code: 'PasswordTooLong', params: { max: 128 } },
    ],
  },
  play: async ({ canvas }) => {
    const alert = canvas.getByRole('alert');
    await expect(alert).toHaveTextContent('Enter a valid email address.');
    await expect(alert).toHaveTextContent(
      'The email address can have at most 256 characters.',
    );
    await expect(alert).toHaveTextContent(
      'The password needs at least 15 characters.',
    );
    await expect(alert).toHaveTextContent(
      'The password can have at most 128 characters.',
    );
  },
});

/** Such as codes that a newer API added, and a malformed request, which has none. */
export const SignUpRejectedForUnknownReasons = meta.story({
  args: {
    action: 'signUp',
    errors: [
      { reason: 'invalidInput', code: 'PasswordFromTheFuture', params: {} },
      { reason: 'invalidInput' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Kontorfish rejected your input. Check it and try again.',
    );
  },
});

export const SignUpClosed = meta.story({
  args: { errors: [{ reason: 'signUpClosed' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Sign-up is closed, because this Kontorfish already has a User.',
    );
  },
});
