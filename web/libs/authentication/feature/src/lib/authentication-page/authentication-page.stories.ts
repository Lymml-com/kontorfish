import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  getGetApiManageInfoMockHandler404,
  getGetUserExistsMockHandler,
  getPostApiRegisterMockHandler400,
} from '@kontorfish/authentication/api-client/mocks';
import {
  AuthenticationError,
  AuthenticationStatus,
  AuthenticationStore,
} from '@kontorfish/authentication/data-access';
import { authenticationTranslations } from '@kontorfish/authentication/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { AuthenticationPage } from './authentication-page';

/** Stands in for AuthenticationStore, so the page renders a fixed state without calling the API. */
function fakeStore(
  status: AuthenticationStatus,
  { errors = [] as AuthenticationError[] } = {},
) {
  return {
    status: signal(status).asReadonly(),
    submitting: signal(false).asReadonly(),
    errors: signal(errors).asReadonly(),
    load: fn(),
    signUp: fn(),
    signIn: fn(),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: AuthenticationStore, useValue: store }],
  });

const meta = preview.meta({
  title: 'Authentication/AuthenticationPage',
  component: AuthenticationPage,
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

const newInstanceStore = fakeStore('noUser');

export const NewInstance = meta.story({
  decorators: [withFakeStore(newInstanceStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Email address'), 'a@b.example');
    await userEvent.type(canvas.getByLabelText('Password'), 'abcdefghijklmno');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign up' }));

    await expect(newInstanceStore.signUp).toHaveBeenCalledExactlyOnceWith({
      email: 'a@b.example',
      password: 'abcdefghijklmno',
    });
  },
});

const signedOutStore = fakeStore('signedOut', {
  errors: [{ reason: 'signInFailed' }],
});

export const SignedOut = meta.story({
  decorators: [withFakeStore(signedOutStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "You're signed up, but signing in failed.",
    );
    await userEvent.type(canvas.getByLabelText('Email address'), 'a@b.example');
    await userEvent.type(canvas.getByLabelText('Password'), 'abcdefghijklmno');
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));

    await expect(signedOutStore.signIn).toHaveBeenCalledExactlyOnceWith({
      email: 'a@b.example',
      password: 'abcdefghijklmno',
    });
  },
});

/** Only visible until the page the visitor opened has loaded. */
export const SignedIn = meta.story({
  decorators: [withFakeStore(fakeStore('signedIn'))],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      "You're signed in.",
    );
    await expect(canvas.getByRole('link', { name: 'Continue' })).toBeVisible();
  },
});

export const Loading = meta.story({
  decorators: [withFakeStore(fakeStore('loading'))],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

const unreachableStore = fakeStore('unreachable');

export const Unreachable = meta.story({
  decorators: [withFakeStore(unreachableStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(unreachableStore.load).toHaveBeenCalledOnce();
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RejectedByApi = meta.story({
  decorators: [
    applicationConfig({ providers: [provideApi()] }),
    moduleMetadata({ providers: [AuthenticationStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetUserExistsMockHandler({ userExists: false }),
      getGetApiManageInfoMockHandler404(),
      getPostApiRegisterMockHandler400({
        errors: [
          {
            pointer: '#/password',
            code: 'PasswordTooShort',
            params: { min: 15 },
            detail: 'Passwords must be at least 15 characters.',
          },
        ],
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Sign up' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'The password needs at least 15 characters.',
    );
  },
});
