import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  RecurringTransactionsError,
  RecurringTransactionsStore,
} from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import {
  FORMAT_LANGUAGE,
  LoadStatus,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { NewRecurringTransactionPage } from './new-recurring-transaction-page';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for RecurringTransactionsStore, so the page renders a fixed state without calling the API. */
function fakeStore(formStatus: LoadStatus, accounts = [visa, wallet]) {
  return {
    formStatus: signal(formStatus).asReadonly(),
    formAccounts: signal(accounts).asReadonly(),
    payees: signal<{ id: string; name: string }[] | null>([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-landlord', name: 'Landlord' },
    ]).asReadonly(),
    errors: signal<RecurringTransactionsError[]>([]).asReadonly(),
    saving: signal(false).asReadonly(),
    openForm: fn(),
    create: fn(async () => false),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: RecurringTransactionsStore, useValue: store }],
  });

const meta = preview.meta({
  title: 'RecurringTransactions/NewRecurringTransactionPage',
  component: NewRecurringTransactionPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          recurringTransactionsTranslations,
        ),
        { provide: FORMAT_LANGUAGE, useValue: 'en-US' },
        { provide: TIME_ZONE, useValue: signal('Pacific/Kiritimati') },
      ],
    }),
  ],
});

const loadedStore = fakeStore('loaded');

/** The first date starts as today in the User's time zone: Kiritimati is 14 hours ahead of UTC all year. */
export const SetUp = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(loadedStore.openForm).toHaveBeenCalledOnce();
    const inKiritimati = new Date(Date.now() + 14 * 60 * 60 * 1000);
    const today = inKiritimati.toISOString().slice(0, 10);

    await userEvent.selectOptions(canvas.getByLabelText('Account'), 'Wallet');
    await userEvent.type(canvas.getByLabelText('Amount'), '1,200');
    await userEvent.type(canvas.getByLabelText('Title'), 'Rent');
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(canvas.getByRole('option', { name: 'Landlord' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(loadedStore.create).toHaveBeenCalledExactlyOnceWith('1', {
      amount: -120000,
      title: 'Rent',
      payee: 'Landlord',
      description: '',
      intervalCount: 1,
      intervalUnit: 'months',
      firstDate: today,
      endDate: null,
    });
  },
});

const transferStore = fakeStore('loaded');

export const SetUpTransfer = meta.story({
  decorators: [withFakeStore(transferStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Amount'), '50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Plan');
    await userEvent.type(canvas.getByLabelText('Payee'), 'wallet');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(transferStore.create).toHaveBeenCalledExactlyOnceWith(
      '2',
      expect.objectContaining({
        amount: -5000,
        payee: '',
        otherAccountId: '1',
      }),
    );
  },
});

export const WithoutAccounts = meta.story({
  decorators: [withFakeStore(fakeStore('loaded', []))],
  play: async ({ canvas }) => {
    await expect(canvas.queryByLabelText('Account')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toBeVisible();
  },
});

const failedStore = fakeStore('failed', []);

export const Failed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    failedStore.openForm.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.openForm).toHaveBeenCalledOnce();
  },
});
