import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { getCreateAccountMockHandler400 } from '@kontorfish/accounts/api-client/mocks';
import { AccountsError, AccountsStore } from '@kontorfish/accounts/data-access';
import { accountsTranslations } from '@kontorfish/accounts/ui';
import {
  AUTOMATIC_TIME_ZONE,
  provideApi,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { expect, fn } from 'storybook/test';
import { CreateAccountPage } from './create-account-page';

const meta = preview.meta({
  title: 'Accounts/CreateAccountPage',
  component: CreateAccountPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          accountsTranslations,
        ),
      ],
    }),
  ],
});

const store = {
  errors: signal<AccountsError[]>([]).asReadonly(),
  saving: signal(false).asReadonly(),
  clearErrors: fn(),
  create: fn(async () => true),
};

export const Create = meta.story({
  decorators: [
    moduleMetadata({
      providers: [{ provide: AccountsStore, useValue: store }],
    }),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Name'), 'Wallet');
    await userEvent.selectOptions(canvas.getByLabelText('Type'), 'Cash');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(store.create).toHaveBeenCalledExactlyOnceWith({
      name: 'Wallet',
      type: 'cash',
      currency: 'EUR',
      startingBalance: null,
    });
  },
});

/** Midway is 25 hours behind Kiritimati, so the two are never on the same day. */
export const OnOtherDayThanDevice = meta.story({
  decorators: [
    moduleMetadata({
      providers: [
        { provide: AccountsStore, useValue: store },
        { provide: TIME_ZONE, useValue: signal('Pacific/Midway') },
        {
          provide: AUTOMATIC_TIME_ZONE,
          useValue: signal('Pacific/Kiritimati'),
        },
      ],
    }),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        "Counts from today in Midway. On your device, it's a different day.",
      ),
    ).toBeVisible();
  },
});

const requested = fn();

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RejectedByApi = meta.story({
  decorators: [
    applicationConfig({ providers: [provideRouter([]), provideApi()] }),
    moduleMetadata({ providers: [AccountsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getCreateAccountMockHandler400({
        errors: [
          {
            pointer: '#/name',
            code: 'name.tooLong',
            params: { max: 100 },
            detail: 'Only for developers.',
          },
        ],
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'The name can have at most 100 characters.',
    );
  },
});

/** With the keyboard. What is submitted again before the API has answered isn't sent. */
export const FocusAfterFailure = meta.story({
  decorators: [
    applicationConfig({ providers: [provideRouter([]), provideApi()] }),
    moduleMetadata({ providers: [AccountsStore] }),
  ],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    msw.use(
      http.post('*/api/accounts', async () => {
        requested();
        // Long enough for the browser to take the focus from a disabled button.
        await delay(100);
        return new HttpResponse(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const create = canvas.getByRole('button', { name: 'Create Account' });
    create.focus();
    await userEvent.keyboard('{Enter}{Enter}');

    await expect(await canvas.findByRole('alert')).toBeVisible();
    await expect(create).toHaveFocus();
    await expect(requested).toHaveBeenCalledOnce();
  },
});
