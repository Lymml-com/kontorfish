import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { getGetRecurringTransactionMockHandler404 } from '@kontorfish/recurring-transactions/api-client/mocks';
import {
  RecurringTransactionListStore,
  RecurringTransactionPageStore,
  RecurringTransactionsStore,
  ShownRecurringTransaction,
} from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import {
  DeletionError,
  FORMAT_LANGUAGE,
  LoadStatus,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { RecurringTransactionPage } from './recurring-transaction-page';

const rent: ShownRecurringTransaction = {
  id: 'r',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: -120000,
  title: 'Rent',
  payee: { id: 'p-landlord', name: 'Landlord' },
  otherAccount: null,
  description: null,
  intervalCount: 1,
  intervalUnit: 'months',
  nextDate: '2027-01-31',
  endDate: null,
  version: 7,
};

/** Stands in for RecurringTransactionPageStore, so the page renders a fixed state without calling the API. */
function fakeStore(status: LoadStatus) {
  return {
    status: signal(status).asReadonly(),
    recurringTransaction: signal(
      status === 'loaded' ? rent : undefined,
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
      { provide: RecurringTransactionPageStore, useValue: store },
      { provide: RecurringTransactionsStore, useValue: {} },
    ],
  });
const withRealStore = moduleMetadata({
  providers: [
    RecurringTransactionListStore,
    RecurringTransactionPageStore,
    RecurringTransactionsStore,
  ],
});

const params = { recurringTransactionId: 'r' };

const meta = preview.meta({
  title: 'RecurringTransactions/RecurringTransactionPage',
  component: RecurringTransactionPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          recurringTransactionsTranslations,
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
    await expect(loadedStore.load).toHaveBeenCalledExactlyOnceWith('r');
    await expect(canvas.getByRole('heading', { name: 'Rent' })).toBeVisible();
    await expect(canvas.getByText('01/31/2027')).toBeVisible();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete recurring transaction' }),
    );
    await expect(loadedStore.delete).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(loadedStore.delete).toHaveBeenCalledExactlyOnceWith(rent),
    );
  },
});

const shown = signal<ShownRecurringTransaction>(rent);
const changingStore = {
  ...fakeStore('loaded'),
  recurringTransaction: shown.asReadonly(),
};

/** A newer state appears while the question is open, which is about the older one. */
export const ChangedWhileAsked = meta.story({
  decorators: [withFakeStore(changingStore)],
  beforeEach: () => shown.set(rent),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Delete recurring transaction' }),
    );
    const confirm = await screen.findByRole('button', { name: 'Delete' });
    shown.set({ ...rent, title: 'Flat', version: 8 });
    await expect(
      await canvas.findByRole('heading', { name: 'Flat', hidden: true }),
    ).toBeVisible();

    await userEvent.click(confirm);

    await waitFor(() =>
      expect(changingStore.delete).toHaveBeenCalledExactlyOnceWith(rent),
    );
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your recurring transaction couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.reload).toHaveBeenCalledOnce();
  },
});

export const MissingFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    msw.use(getGetRecurringTransactionMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', {
        name: 'Recurring transaction not found',
      }),
    ).toBeVisible();
  },
});

const requested = fn();

/** With the keyboard. Nothing is deleted, and the button keeps the focus while the current state loads. */
export const ChangedMeanwhileFromApi = meta.story({
  decorators: [withRealStore],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    let current = rent;
    msw.use(
      http.get(
        '*/api/recurring-transactions/:recurringTransactionId',
        async () => {
          await delay(100);
          return HttpResponse.json(current);
        },
      ),
      http.delete(
        '*/api/recurring-transactions/:recurringTransactionId',
        async ({ request }) => {
          requested(new URL(request.url).search);
          current = { ...rent, title: 'Flat', version: 8 };
          // Long enough for the browser to take the focus from a disabled button.
          await delay(100);
          return new HttpResponse(null, { status: 409 });
        },
      ),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const open = await canvas.findByRole('button', {
      name: 'Delete recurring transaction',
    });
    open.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete' }),
    );

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'for example because it was due, so nothing was deleted',
    );
    await expect(canvas.getByRole('heading', { name: 'Flat' })).toBeVisible();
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
