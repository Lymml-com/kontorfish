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
  StartingBalanceStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, fn } from 'storybook/test';
import { NewStartingBalancePage } from './new-starting-balance-page';

/** Stands in for StartingBalanceStore, so the page renders a fixed state without calling the API. */
function fakeStore(
  formStatus: AccountStatus,
  errors: TransactionsError[] = [],
) {
  const account = { id: '1', name: 'Wallet', type: 'cash', currency: 'EUR' };
  return {
    formStatus: signal(formStatus).asReadonly(),
    formAccount: signal(
      formStatus === 'loaded' ? account : undefined,
    ).asReadonly(),
    errors: signal(errors).asReadonly(),
    saving: signal(false).asReadonly(),
    openForm: fn(),
    addStartingBalance: fn(async () => false),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: StartingBalanceStore, useValue: store }],
  });

const params = { accountId: '1' };

const meta = preview.meta({
  title: 'Transactions/NewStartingBalancePage',
  component: NewStartingBalancePage,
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
export const Add = meta.story({
  decorators: [withFakeStore(loadedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(loadedStore.openForm).toHaveBeenCalledExactlyOnceWith('1');
    const inKiritimati = new Date(Date.now() + 14 * 60 * 60 * 1000);
    const today = inKiritimati.toISOString().slice(0, 10);
    await expect(canvas.getByLabelText('Date')).toHaveValue(today);

    await userEvent.type(canvas.getByLabelText('Amount'), '-20');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(
      loadedStore.addStartingBalance,
    ).toHaveBeenCalledExactlyOnceWith('1', { amount: -2000, date: today });
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/accounts\/1$/),
    );
  },
});

/** Another request added one in the meantime. */
export const AlreadyThere = meta.story({
  decorators: [
    withFakeStore(
      fakeStore('loaded', [
        { reason: 'invalidInput', code: 'startingBalance.exists', params: {} },
      ]),
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This Account already has a starting balance.',
    );
  },
});

export const AccountMissing = meta.story({
  decorators: [withFakeStore(fakeStore('missing'))],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Account not found' }),
    ).toBeVisible();
  },
});
