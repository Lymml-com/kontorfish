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
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  TransactionsError,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, fn, within } from 'storybook/test';
import { NewTransactionPage } from './new-transaction-page';

const wallet = { id: '1', name: 'Wallet', currency: 'EUR' };
const visa = { id: '2', name: 'Visa', currency: 'EUR' };

/** Stands in for TransactionsStore, so the page renders a fixed state without calling the API. */
/** `accountId`: the Account in the page's address, if any. */
function fakeStore(
  formStatus: LoadStatus,
  accounts = [visa, wallet],
  accountId: string | null = '1',
) {
  const isLoaded = formStatus === 'loaded';
  return {
    formStatus: signal(formStatus).asReadonly(),
    formAccounts: signal(isLoaded ? accounts : []).asReadonly(),
    formAccount: signal(
      isLoaded ? accounts.find(({ id }) => id === accountId) : undefined,
    ).asReadonly(),
    payees: signal<{ id: string; name: string }[] | null>([
      { id: 'p-rewe', name: 'Rewe' },
      { id: 'p-visa', name: 'Visa' },
    ]).asReadonly(),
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

/** Opened from the Wallet's page, or from the overview without `accountId`. */
const routeTo = (params: Record<string, string>) => ({
  provide: ActivatedRoute,
  useValue: { paramMap: of(convertToParamMap(params)), snapshot: { params } },
});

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
        routeTo({ accountId: '1' }),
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
    await expect(canvas.getByLabelText('Account')).toHaveDisplayValue('Wallet');

    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(loadedStore.record).toHaveBeenCalledExactlyOnceWith('1', {
      amount: -350,
      date: today,
      title: 'Coffee',
      description: '',
    });
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
  },
});

const transferStore = fakeStore('loaded');

export const RecordTransfer = meta.story({
  decorators: [withFakeStore(transferStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Payee'), 'vis');
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Your Accounts' })).getByRole(
        'option',
        { name: 'Visa' },
      ),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(transferStore.record).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({ otherAccountId: '2' }),
    );
  },
});

const payeeStore = fakeStore('loaded');

/** Picking the payee that has the name of an Account records no transfer. */
export const RecordWithKnownPayee = meta.story({
  decorators: [withFakeStore(payeeStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payee'));
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Payees' })).getByRole(
        'option',
        { name: 'Visa' },
      ),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(payeeStore.record).toHaveBeenCalledExactlyOnceWith('1', {
      amount: null,
      date: expect.any(String),
      title: '',
      payeeId: 'p-visa',
      description: '',
    });
  },
});

const withoutPayeesStore = {
  ...fakeStore('loaded'),
  payees: signal(null).asReadonly(),
};

export const PayeesNotLoaded = meta.story({
  decorators: [withFakeStore(withoutPayeesStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Payee'), 'Rewe');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(withoutPayeesStore.record).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({ payeeName: 'Rewe' }),
    );
  },
});

const overviewStore = fakeStore('loaded', [visa, wallet], null);

/** From the overview, the User chooses the Account, and cancelling leads back there. */
export const FromOverview = meta.story({
  decorators: [
    withFakeStore(overviewStore),
    moduleMetadata({ providers: [routeTo({})] }),
  ],
  play: async ({ canvas, userEvent }) => {
    await expect(overviewStore.openForm).toHaveBeenCalledExactlyOnceWith(
      undefined,
    );
    const account = canvas.getByLabelText('Account');
    await expect(account).toHaveDisplayValue('Visa');
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/$/),
    );

    await userEvent.selectOptions(account, 'Wallet');
    await userEvent.type(canvas.getByLabelText('Amount'), '3.50');
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(overviewStore.record).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({ amount: -350, title: 'Coffee' }),
    );
  },
});

const emptyStore = fakeStore('loaded', []);

/** Without any Account there is nothing to choose, so the page leads to creating one. */
export const WithoutAccounts = meta.story({
  decorators: [withFakeStore(emptyStore)],
  play: async ({ canvas }) => {
    await expect(canvas.queryByLabelText('Account')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Create your first Account' }),
    ).toBeVisible();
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
