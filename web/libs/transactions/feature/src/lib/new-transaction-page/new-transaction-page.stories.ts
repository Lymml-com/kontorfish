import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { FORMAT_LANGUAGE, TIME_ZONE } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  AccountStatus,
  TransactionsError,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, fn } from 'storybook/test';
import { NewTransactionPage } from './new-transaction-page';

/** Stands in for TransactionsStore, so the page renders a fixed state without calling the API. */
function fakeStore(formStatus: AccountStatus) {
  const account = { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR' };
  return {
    formStatus: signal(formStatus).asReadonly(),
    formAccount: signal(
      formStatus === 'loaded' ? account : undefined,
    ).asReadonly(),
    errors: signal<TransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openForm: fn(),
    record: fn(async () => false),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: TransactionsStore, useValue: store }],
  });

const params = { accountId: '1' };

const meta = preview.meta({
  title: 'Transactions/NewTransactionPage',
  component: NewTransactionPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          transactionsTranslations,
        ),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
        { provide: TIME_ZONE, useValue: signal('Pacific/Kiritimati') },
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

/** The date starts as today in the User's time zone: Kiritimati is 14 hours ahead of UTC all year. */
export const Record = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(loadedStore.openForm).toHaveBeenCalledExactlyOnceWith('1');
    const inKiritimati = new Date(Date.now() + 14 * 60 * 60 * 1000);
    const today = inKiritimati.toISOString().slice(0, 10);
    await expect(canvas.getByLabelText('Date')).toHaveValue(today);

    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(loadedStore.record).toHaveBeenCalledExactlyOnceWith('1', {
      amount: -350,
      date: today,
      title: 'Coffee',
      payee: '',
      description: '',
    });
  },
});

const failedStore = fakeStore('failed');

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.openForm.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.openForm).toHaveBeenCalledExactlyOnceWith('1');
  },
});
