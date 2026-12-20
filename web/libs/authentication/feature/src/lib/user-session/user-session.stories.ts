import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  AuthenticationStatus,
  AuthenticationStore,
} from '@kontorfish/authentication/data-access';
import { authenticationTranslations } from '@kontorfish/authentication/ui';
import { LOAD_PAGE } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { UserSession } from './user-session';

/** Stands in for AuthenticationStore; `signsOut` is whether signing out works. */
function setup(status: AuthenticationStatus, { signsOut = true } = {}) {
  const signOutFailed = signal(false);
  const store = {
    status: signal(status).asReadonly(),
    email: signal('first@example.com').asReadonly(),
    signingOut: signal(false).asReadonly(),
    signOutFailed: signOutFailed.asReadonly(),
    signOut: fn(async () => {
      signOutFailed.set(!signsOut);
      return signsOut;
    }),
  };
  const loadPage = fn();
  const decorator = moduleMetadata({
    providers: [
      { provide: AuthenticationStore, useValue: store },
      { provide: LOAD_PAGE, useValue: loadPage },
    ],
  });
  return { store, loadPage, decorator };
}

const meta = preview.meta({
  title: 'Authentication/UserSession',
  component: UserSession,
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
});

const signedIn = setup('signedIn');

/** Signing out loads the sign-in page from the server. */
export const SignedIn = meta.story({
  decorators: [signedIn.decorator],
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByText('Signed in as first@example.com'),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(signedIn.loadPage).toHaveBeenCalledExactlyOnceWith('/sign-in'),
    );
  },
});

const failing = setup('signedIn', { signsOut: false });

export const SignOutFails = meta.story({
  decorators: [failing.decorator],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "you're still signed in",
    );
    await expect(failing.loadPage).not.toHaveBeenCalled();
  },
});

export const SignedOut = meta.story({
  decorators: [setup('signedOut').decorator],
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.queryByText(/Signed in as/)).toBeNull();
  },
});
