import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  getGetStartingBalanceMockHandler,
  getGetStartingBalanceMockHandler404,
} from '@kontorfish/transactions/api-client/mocks';
import {
  AccountPageStore,
  OpenedStartingBalance,
  TransactionsError,
  StartingBalanceStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { EditStartingBalancePage } from './edit-starting-balance-page';

const startingBalance: OpenedStartingBalance = {
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: 10000,
  date: '2026-12-01',
  version: 7,
};

/** Stands in for StartingBalanceStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  return {
    startingBalanceStatus: signal(status).asReadonly(),
    startingBalance: signal(
      status === 'loaded' ? startingBalance : undefined,
    ).asReadonly(),
    errors: signal<TransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openStartingBalance: fn(),
    editStartingBalance: fn(async () => false),
    deleteStartingBalance: fn(async () => false),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: StartingBalanceStore, useValue: store }],
  });

const params = { accountId: '1' };

const meta = preview.meta({
  title: 'Transactions/EditStartingBalancePage',
  component: EditStartingBalancePage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
        provideApi(),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap(params)),
            snapshot: { params },
          },
        },
      ],
    }),
  ],
});

const correctedStore = fakeStore('loaded');

export const Correct = meta.story({
  decorators: [withFakeStore(correctedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(
      correctedStore.openStartingBalance,
    ).toHaveBeenCalledExactlyOnceWith('1');

    const amount = canvas.getByLabelText('Amount');
    await userEvent.clear(amount);
    await userEvent.type(amount, '-100');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(
      correctedStore.editStartingBalance,
    ).toHaveBeenCalledExactlyOnceWith('1', {
      amount: -10000,
      date: '2026-12-01',
      version: 7,
    });
  },
});

const deletedStore = fakeStore('loaded');

export const Delete = meta.story({
  decorators: [withFakeStore(deletedStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete starting balance' }),
    );
    await expect(deletedStore.deleteStartingBalance).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(
        deletedStore.deleteStartingBalance,
      ).toHaveBeenCalledExactlyOnceWith('1', 7),
    );
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.openStartingBalance.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(
      failedStore.openStartingBalance,
    ).toHaveBeenCalledExactlyOnceWith('1');
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const LoadedFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, StartingBalanceStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(getGetStartingBalanceMockHandler(startingBalance));
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText('Amount')).toHaveValue('100.00');
    await expect(canvas.getByLabelText('Date')).toHaveValue('2026-12-01');
    await expect(canvas.getByText('Account: Wallet')).toBeVisible();
  },
});

/** Also if the Account has none. */
export const MissingFromApi = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, StartingBalanceStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(getGetStartingBalanceMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', {
        name: 'Starting balance not found',
      }),
    ).toBeVisible();
  },
});

const requested = fn();

/** With the keyboard. Neither what was entered nor the focus gets lost, and nothing is sent twice. */
export const ChangedMeanwhile = meta.story({
  decorators: [
    moduleMetadata({ providers: [AccountPageStore, StartingBalanceStore] }),
  ],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    const reject = async ({ request }: { request: Request }) => {
      requested(request.method);
      // Long enough for the browser to take the focus from a disabled button.
      await delay(100);
      return new HttpResponse(null, { status: 409 });
    };
    msw.use(
      getGetStartingBalanceMockHandler(startingBalance),
      http.put('*/api/accounts/:accountId/starting-balance', reject),
      http.delete('*/api/accounts/:accountId/starting-balance', reject),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save' });
    save.focus();
    await userEvent.keyboard('{Enter}{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'changed in the meantime',
    );
    await expect(save).toHaveFocus();
    await expect(requested).toHaveBeenCalledExactlyOnceWith('PUT');

    const open = canvas.getByRole('button', {
      name: 'Delete starting balance',
    });
    open.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(requested).toHaveBeenLastCalledWith('DELETE'));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'changed in the meantime',
    );
    await expect(open).toHaveFocus();
    await expect(requested).toHaveBeenCalledTimes(2);
  },
});
