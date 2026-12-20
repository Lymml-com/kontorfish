import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  getCreateAccountMockHandler400,
  getListAccountsMockHandler,
} from '@kontorfish/accounts/api-client/mocks';
import { AccountsStore } from '@kontorfish/accounts/data-access';
import { provideApi } from '@kontorfish/shared/data-access';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { CreateAccountPage } from './create-account-page';

const meta = preview.meta({
  title: 'Accounts/CreateAccountPage',
  component: CreateAccountPage,
  decorators: [applicationConfig({ providers: [provideRouter([])] })],
});

const store = {
  errors: signal<string[]>([]).asReadonly(),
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

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RejectedByApi = meta.story({
  decorators: [
    applicationConfig({ providers: [provideRouter([]), provideApi()] }),
    moduleMetadata({ providers: [AccountsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getListAccountsMockHandler({ accounts: [] }),
      getCreateAccountMockHandler400({ errors: { name: ['Enter a name.'] } }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create Account' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Enter a name.',
    );
  },
});
