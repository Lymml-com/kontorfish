import preview from '#storybook/preview';
import { expect, fn } from 'storybook/test';
import { SessionBar } from './session-bar';

const meta = preview.meta({
  title: 'Authentication/SessionBar',
  component: SessionBar,
  args: {
    email: 'first@example.com',
    signingOut: false,
    signOutFailed: false,
    signOut: fn(),
  },
});

export const SignedIn = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByText('Signed in as first@example.com'),
    ).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));

    await expect(args.signOut).toHaveBeenCalledOnce();
  },
});

export const SigningOut = meta.story({
  args: { signingOut: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Sign out' }),
    ).toBeDisabled();
  },
});

export const SignOutFailed = meta.story({
  args: { signOutFailed: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "you're still signed in",
    );
  },
});
