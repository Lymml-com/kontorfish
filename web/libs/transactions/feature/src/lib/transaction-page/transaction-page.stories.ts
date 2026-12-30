import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  DeletionError,
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { getGetTransactionMockHandler404 } from '@kontorfish/transactions/api-client/mocks';
import {
  AccountPageStore,
  OpeningTransaction,
  OrdinaryTransaction,
  ShownTransaction,
  StartingBalanceStore,
  TransactionPageStore,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import {
  applicationConfig,
  moduleMetadata,
  StoryContext,
} from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { TransactionPage } from './transaction-page';

const coffee: OrdinaryTransaction = {
  id: 'a',
  type: 'ordinary',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -350,
  date: '2999-12-01',
  title: 'Coffee',
  payee: { id: 'p-corner-shop', name: 'Corner shop' },
  otherAccount: null,
  otherSide: null,
  description: null,
  recurringTransaction: null,
  version: 7,
  otherVersion: null,
};

const opening: OpeningTransaction = {
  ...coffee,
  type: 'opening',
  date: '2026-12-01',
  title: null,
  payee: null,
};

/** Stands in for TransactionPageStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus, transaction: ShownTransaction = coffee) {
  return {
    status: signal(status).asReadonly(),
    transaction: signal(
      status === 'loaded' ? transaction : undefined,
    ).asReadonly(),
    deletionError: signal<DeletionError | null>(null).asReadonly(),
    busy: signal(false).asReadonly(),
    load: fn(),
    reload: fn(),
    unload: fn(),
    delete: fn(async () => false),
  };
}

const withFakeStore = (store: object) =>
  moduleMetadata({
    providers: [
      { provide: TransactionPageStore, useValue: store },
      { provide: TransactionsStore, useValue: {} },
      { provide: StartingBalanceStore, useValue: {} },
    ],
  });
const withRealStore = moduleMetadata({
  providers: [
    AccountPageStore,
    TransactionPageStore,
    TransactionsStore,
    StartingBalanceStore,
  ],
});

const params = { transactionId: 'a' };

const meta = preview.meta({
  title: 'Transactions/TransactionPage',
  component: TransactionPage,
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

const loadedStore = fakeStore('loaded');

export const Loaded = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(loadedStore.load).toHaveBeenCalledExactlyOnceWith('a');
    await expect(canvas.getByRole('heading', { name: 'Coffee' })).toBeVisible();
    await expect(canvas.getByText('Upcoming')).toBeVisible();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete transaction' }),
    );
    await expect(loadedStore.delete).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(loadedStore.delete).toHaveBeenCalledExactlyOnceWith(coffee),
    );
  },
});

const openingStore = fakeStore('loaded', opening);

export const StartingBalance = meta.story({
  decorators: [withFakeStore(openingStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Starting balance' }),
    ).toBeVisible();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete starting balance' }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(openingStore.delete).toHaveBeenCalledExactlyOnceWith(opening),
    );
  },
});

/** A newer state appears while the question is open, which is about the older one. */
const changesWhileAsked = (transaction: ShownTransaction, name: string) => {
  const shown = signal<ShownTransaction | undefined>(undefined);
  const store = { ...fakeStore('loaded'), transaction: shown };
  return {
    decorators: [withFakeStore(store)],
    beforeEach: () => shown.set(transaction),
    play: async ({
      canvas,
      userEvent,
    }: Pick<StoryContext, 'canvas' | 'userEvent'>) => {
      await userEvent.click(canvas.getByRole('button', { name }));
      const confirm = await screen.findByRole('button', { name: 'Delete' });
      shown.set({ ...transaction, amount: 99900, version: 8 });
      await expect(await canvas.findByText('€ 999.00')).toBeVisible();

      await userEvent.click(confirm);

      await waitFor(() =>
        expect(store.delete).toHaveBeenCalledExactlyOnceWith(transaction),
      );
    },
  };
};

export const ChangedWhileAsked = meta.story({
  ...changesWhileAsked(coffee, 'Delete transaction'),
});

export const StartingBalanceChangedWhileAsked = meta.story({
  ...changesWhileAsked(opening, 'Delete starting balance'),
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your transaction couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.reload).toHaveBeenCalledOnce();
  },
});

export const MissingFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    msw.use(getGetTransactionMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Transaction not found' }),
    ).toBeVisible();
  },
});

const requested = fn();

/** With the keyboard. Nothing is deleted, and the button keeps the focus while the current state loads. */
export const ChangedMeanwhileFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    let current = coffee;
    msw.use(
      http.get('*/api/transactions/:transactionId', async () => {
        await delay(100);
        return HttpResponse.json(current);
      }),
      http.delete('*/api/transactions/:transactionId', async ({ request }) => {
        requested(new URL(request.url).search);
        current = { ...coffee, title: 'Tea', version: 8 };
        // Long enough for the browser to take the focus from a disabled button.
        await delay(100);
        return new HttpResponse(null, { status: 409 });
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const open = await canvas.findByRole('button', {
      name: 'Delete transaction',
    });
    open.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'changed in the meantime, so nothing was deleted',
    );
    await expect(canvas.getByRole('heading', { name: 'Tea' })).toBeVisible();
    await expect(open).toHaveFocus();
    await expect(requested).toHaveBeenCalledExactlyOnceWith('?version=7');

    await userEvent.keyboard('{Enter}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );
    await waitFor(() =>
      expect(requested).toHaveBeenLastCalledWith('?version=8'),
    );
  },
});
