import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetAccountMockHandler,
  getGetAccountMockHandler404,
} from '@kontorfish/accounts/api-client/mocks';
import {
  AccountsError,
  AccountsStore,
  OpenedAccount,
  OpenedAccountStatus,
} from '@kontorfish/accounts/data-access';
import { accountsTranslations } from '@kontorfish/accounts/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, fn } from 'storybook/test';
import { EditAccountPage } from './edit-account-page';

const wallet: OpenedAccount = {
  id: '1',
  name: 'Wallet',
  type: 'cash',
  currency: 'EUR',
  version: 7,
};

/** Stands in for AccountsStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: OpenedAccountStatus, account?: OpenedAccount) {
  return {
    openedStatus: signal(status).asReadonly(),
    opened: signal(account).asReadonly(),
    errors: signal<AccountsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    open: fn(),
    edit: fn(async () => true),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({ providers: [{ provide: AccountsStore, useValue: store }] });

const params = { accountId: '1' };
const route = {
  provide: ActivatedRoute,
  useValue: { paramMap: of(convertToParamMap(params)), snapshot: { params } },
};

const meta = preview.meta({
  title: 'Accounts/EditAccountPage',
  component: EditAccountPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          accountsTranslations,
        ),
        provideApi(),
        route,
      ],
    }),
  ],
});

const loadedStore = fakeStore('loaded', wallet);

export const Edit = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(loadedStore.open).toHaveBeenCalledExactlyOnceWith('1');
    await userEvent.type(canvas.getByLabelText('Name'), ' 2');
    await userEvent.selectOptions(canvas.getByLabelText('Type'), 'Other');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(loadedStore.edit).toHaveBeenCalledExactlyOnceWith('1', {
      name: 'Wallet 2',
      type: 'other',
      version: 7,
    });
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.open.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.open).toHaveBeenCalledExactlyOnceWith('1');
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [AccountsStore] })],
  beforeEach: ({ msw }) => {
    msw.use(getGetAccountMockHandler(wallet));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText('Name')).toHaveValue('Wallet');
    await expect(canvas.getByLabelText('Type')).toHaveValue('cash');
  },
});

export const MissingFromApi = meta.story({
  decorators: [moduleMetadata({ providers: [AccountsStore] })],
  beforeEach: ({ msw }) => {
    msw.use(getGetAccountMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Account not found' }),
    ).toBeVisible();
  },
});
