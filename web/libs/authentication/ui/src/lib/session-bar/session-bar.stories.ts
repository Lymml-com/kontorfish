import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { authenticationTranslations } from '../translations/authentication.translations';
import { SessionBar } from './session-bar';

const meta = preview.meta({
  title: 'Authentication/SessionBar',
  component: SessionBar,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          authenticationTranslations,
        ),
      ],
    }),
  ],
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
    await expect(
      canvas.getByRole('link', { name: 'Preferences' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/user\/preferences$/));

    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));

    await expect(args.signOut).toHaveBeenCalledOnce();
  },
});

export const SigningOut = meta.story({
  args: { signingOut: true },
  play: async ({ args, canvas, userEvent }) => {
    const signOut = canvas.getByRole('button', { name: 'Sign out' });
    await expect(signOut).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(signOut);

    await expect(args.signOut).not.toHaveBeenCalled();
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
