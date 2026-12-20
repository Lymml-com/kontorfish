import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  getListAccountsMockHandler,
  getListAccountsMockHandler404,
} from '@kontorfish/accounts/api-client/mocks';
import {
  Account,
  AccountsStatus,
  AccountsStore,
} from '@kontorfish/accounts/data-access';
import { accountsTranslations } from '@kontorfish/accounts/ui';
import { FORMAT_LANGUAGE, provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { OverviewPage } from './overview-page';

/** Stands in for AccountsStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: AccountsStatus, accounts: Account[] = []) {
  return {
    status: signal(status).asReadonly(),
    accounts: signal(accounts).asReadonly(),
    load: fn(),
    unload: fn(),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({ providers: [{ provide: AccountsStore, useValue: store }] });

const wallet: Account = {
  id: '1',
  name: 'Wallet',
  type: 'cash',
  currency: 'EUR',
  balance: 1250,
  projectedBalance: null,
};

const meta = preview.meta({
  title: 'Accounts/OverviewPage',
  component: OverviewPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          accountsTranslations,
        ),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
      ],
    }),
  ],
});

export const WithAccounts = meta.story({
  decorators: [withFakeStore(fakeStore('loaded', [wallet]))],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('row', { name: /^Wallet Cash €\s12\.50$/ }),
    ).toBeVisible();
  },
});

export const WithoutAccounts = meta.story({
  decorators: [withFakeStore(fakeStore('loaded'))],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toBeVisible();
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.load.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.load).toHaveBeenCalledOnce();
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RecoversFromApiFailure = meta.story({
  decorators: [
    applicationConfig({ providers: [provideRouter([]), provideApi()] }),
    moduleMetadata({ providers: [AccountsStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(getListAccountsMockHandler404());
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your Accounts couldn't be loaded.",
    );

    msw.use(getListAccountsMockHandler({ accounts: [wallet] }));
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      await canvas.findByRole('row', { name: /^Wallet Cash €\s12\.50$/ }),
    ).toBeVisible();
  },
});
