import preview from '#storybook/preview';
import { expect, fn } from 'storybook/test';
import { SignInForm } from './sign-in-form';

const meta = preview.meta({
  title: 'Authentication/SignInForm',
  component: SignInForm,
  args: { errors: [], submitting: false, signIn: fn() },
});

export const Empty = meta.story({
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

    await expect(args.signIn).toHaveBeenCalledExactlyOnceWith({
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
  args: { errors: ['The email address or password is wrong.'] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'The email address or password is wrong.',
    );
    await expect(canvas.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  },
});
