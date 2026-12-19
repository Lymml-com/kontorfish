import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  getGetApiManageInfoMockHandler404,
  getGetUserExistsMockHandler,
  getPostApiRegisterMockHandler400,
} from '@kontorfish/authentication/api-client/mocks';
import {
  AuthenticationStatus,
  AuthenticationStore,
} from '@kontorfish/authentication/data-access';
import { provideApi } from '@kontorfish/shared/data-access';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { SignUpPage } from './sign-up-page';

/** Stands in for AuthenticationStore, so the page renders a fixed state without calling the API. */
function fakeStore(
  status: AuthenticationStatus,
  { email = null as string | null, signUpErrors = [] as string[] } = {},
) {
  return {
    status: signal(status).asReadonly(),
    email: signal(email).asReadonly(),
    signingUp: signal(false).asReadonly(),
    signUpErrors: signal(signUpErrors).asReadonly(),
    load: fn(),
    signUp: fn(),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: AuthenticationStore, useValue: store }],
  });

const meta = preview.meta({
  title: 'Authentication/SignUpPage',
  component: SignUpPage,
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

export const SignedIn = meta.story({
  decorators: [
    withFakeStore(fakeStore('signedIn', { email: 'first@example.com' })),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Signed in as first@example.com',
    );
  },
});

export const Closed = meta.story({
  decorators: [withFakeStore(fakeStore('signedOut'))],
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Sign-up is closed/)).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

export const SignedUpButNotSignedIn = meta.story({
  decorators: [
    withFakeStore(
      fakeStore('signedOut', {
        signUpErrors: ["You're signed up, but signing in failed."],
      }),
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "You're signed up, but signing in failed.",
    );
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
        errors: {
          PasswordTooShort: ['Passwords must be at least 15 characters.'],
        },
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Sign up' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Passwords must be at least 15 characters.',
    );
  },
});
