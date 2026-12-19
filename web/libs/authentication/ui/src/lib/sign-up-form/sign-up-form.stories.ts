import preview from '#storybook/preview';
import { expect, fn } from 'storybook/test';
import { SignUpForm } from './sign-up-form';

const meta = preview.meta({
  title: 'Authentication/SignUpForm',
  component: SignUpForm,
  args: { errors: [], submitting: false, signUp: fn() },
});

export const Empty = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByLabelText('Email address'),
      'first@example.com',
    );
    await userEvent.click(canvas.getByLabelText('Password'));
    await userEvent.paste('correct horse battery staple');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign up' }));

    await expect(args.signUp).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: 'correct horse battery staple',
    });
  },
});

export const Submitting = meta.story({
  args: { submitting: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Sign up' }),
    ).toBeDisabled();
  },
});

export const Rejected = meta.story({
  args: { errors: ['Passwords must be at least 15 characters.'] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Passwords must be at least 15 characters.',
    );
    await expect(canvas.getByRole('button', { name: 'Sign up' })).toBeEnabled();
  },
});
