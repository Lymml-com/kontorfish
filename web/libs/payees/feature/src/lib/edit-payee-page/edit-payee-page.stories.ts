import preview from '#storybook/preview';
import { signal } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetPayeeMockHandler,
  getGetPayeeMockHandler404,
  getListPayeesWithMentionsMockHandler,
} from '@kontorfish/payees/api-client/mocks';
import {
  OpenedPayee,
  Payee,
  PayeeMergeOffer,
  PayeesStore,
} from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { EditError, provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { of } from 'rxjs';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { EditPayeePage } from './edit-payee-page';

const params = { payeeId: '1' };

const meta = preview.meta({
  title: 'Payees/EditPayeePage',
  component: EditPayeePage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideTranslations(() => 'en', sharedTranslations, payeesTranslations),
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

const payee: OpenedPayee = { id: '1', name: 'Rwe', version: 7 };
const listed: Payee = {
  ...payee,
  totals: [],
  countedTransactions: 0,
  transactionCount: 3,
  recurringTransactionCount: 1,
};
const rewe: Payee = {
  id: '2',
  name: 'Rewe',
  totals: [],
  countedTransactions: 0,
  transactionCount: 5,
  recurringTransactionCount: 0,
  version: 8,
};

/** Stands in for PayeesStore: another payee has every new name, and someone else has changed one before each merge. */
function fakePayeesStore() {
  const offeredMerge = signal<PayeeMergeOffer | undefined>(undefined);
  const editErrors = signal<EditError[]>([]);
  const mergeErrors = signal<EditError[]>([]);
  const reset = () => {
    offeredMerge.set(undefined);
    editErrors.set([]);
    mergeErrors.set([]);
  };
  return {
    status: signal('loaded' as const).asReadonly(),
    payees: signal([rewe, listed]).asReadonly(),
    openedStatus: signal('loaded' as const).asReadonly(),
    opened: signal(payee).asReadonly(),
    saving: signal(false).asReadonly(),
    offeredMerge,
    editErrors,
    mergeErrors,
    load: fn(),
    unload: fn(),
    open: fn(reset),
    rename: fn(async () => {
      reset();
      editErrors.set([
        {
          reason: 'invalidInput',
          code: 'name.takenByPayee',
          params: { id: rewe.id, name: rewe.name },
        },
      ]);
      offeredMerge.set({ payee: listed, kept: rewe });
      return false;
    }),
    askToMerge: fn(() => offeredMerge.set({ payee: listed, kept: rewe })),
    declineMerge: fn(() => offeredMerge.set(undefined)),
    merge: fn(async () => {
      reset();
      mergeErrors.set([{ reason: 'outdated' }]);
      return false;
    }),
  };
}

const withFakeStore = (store: ReturnType<typeof fakePayeesStore>) =>
  moduleMetadata({ providers: [{ provide: PayeesStore, useValue: store }] });

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
const withApi = [
  applicationConfig({ providers: [provideApi()] }),
  moduleMetadata({ providers: [PayeesStore] }),
];

/** Has to come before the handler for one payee, whose address also matches the list's. */
const listHandler = () =>
  getListPayeesWithMentionsMockHandler({
    payees: [listed, rewe],
    unknownPayee: null,
  });

const dialogRemoved = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

/** The page says so and keeps what was entered, and the focus. */
export const ChangedMeanwhile = meta.story({
  decorators: withApi,
  beforeEach: ({ msw }) => {
    msw.use(
      listHandler(),
      getGetPayeeMockHandler(payee),
      // Long enough for the browser to take the focus from a disabled button.
      http.put('*/api/payees/:payeeId', async () => {
        await delay(100);
        return new HttpResponse(null, { status: 409 });
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const name = await canvas.findByLabelText('Name');
    await expect(name).toHaveValue('Rwe');
    await userEvent.clear(name);
    await userEvent.type(name, 'Rewe');
    const save = canvas.getByRole('button', { name: 'Save' });
    await userEvent.click(save);

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This payee has been changed in the meantime',
    );
    await expect(name).toHaveValue('Rewe');
    await expect(save).toHaveFocus();
  },
});

const mergingStore = fakePayeesStore();

/** Cancelled first, then confirmed. Someone else has changed one of the payees. */
export const Merge = meta.story({
  decorators: [withFakeStore(mergingStore)],
  play: async ({ canvas, userEvent }) => {
    const choice = await canvas.findByLabelText('Payee to keep');
    await expect(
      canvas.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Choose a payee', 'Rewe']);
    await userEvent.selectOptions(choice, 'Rewe');
    const merge = canvas.getByRole('button', { name: 'Merge into…' });
    await userEvent.click(merge);
    const question = { name: 'Merge “Rwe” into “Rewe”?' };
    const dialog = await screen.findByRole('dialog', question);
    await expect(dialog).toHaveTextContent(
      /3 transactions\s*1 recurring transaction\s*This can't be undone/,
    );

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await dialogRemoved();
    await expect(mergingStore.merge).not.toHaveBeenCalled();
    await expect(merge).toHaveFocus();
    await expect(choice).toHaveValue('2');
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog', question);
    await userEvent.click(screen.getByRole('button', { name: 'Merge' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'One of the two payees has been changed in the meantime, so nothing was merged.',
    );
    await expect(mergingStore.merge).toHaveBeenCalledExactlyOnceWith(
      listed,
      rewe,
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
    await expect(choice).toHaveValue('2');
    await expect(merge).toHaveFocus();
  },
});

/** The list is loaded again, because the payees may have been merged. */
export const MergeWithoutAnswer = meta.story({
  decorators: withApi,
  beforeEach: ({ msw }) => {
    msw.use(
      listHandler(),
      getGetPayeeMockHandler(payee),
      http.post('*/api/payees/:payeeId/merge', () => HttpResponse.error()),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.selectOptions(
      await canvas.findByLabelText('Payee to keep'),
      'Rewe',
    );
    const merge = canvas.getByRole('button', { name: 'Merge into…' });
    await userEvent.click(merge);
    await userEvent.click(await screen.findByRole('button', { name: 'Merge' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Kontorfish got no answer',
    );
    await expect(await canvas.findByLabelText('Payee to keep')).toHaveValue(
      '2',
    );
    await expect(
      canvas.getByRole('button', { name: 'Merge into…' }),
    ).toHaveFocus();
  },
});

/** It isn't a payee, so nothing can be merged into it. */
export const NoMergeIntoUnknownPayee = meta.story({
  decorators: withApi,
  beforeEach: ({ msw }) => {
    msw.use(
      getListPayeesWithMentionsMockHandler({
        payees: [listed],
        unknownPayee: {
          totals: [{ currency: 'EUR', expenses: 1_000, income: 0 }],
          countedTransactions: 1,
        },
      }),
      getGetPayeeMockHandler(payee),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        'There is no other payee to merge this one into.',
      ),
    ).toBeVisible();
    await expect(canvas.queryByText('Unknown payee')).toBeNull();
  },
});

const renamingStore = fakePayeesStore();

/** With the keyboard alone: cancelled first, then confirmed. Someone else has changed one of the payees. */
export const NameTaken = meta.story({
  decorators: [withFakeStore(renamingStore)],
  play: async ({ canvas, userEvent }) => {
    // What was wrong with the other way to merge must not hide what happens here.
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Merge into…' }),
    );
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Choose the payee to keep.',
    );

    const name = canvas.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, ' rewe');
    await userEvent.tab();
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(renamingStore.rename).toHaveBeenCalledExactlyOnceWith('1', {
      name: ' rewe',
      version: 7,
    });
    const question = { name: 'Merge “Rwe” into “Rewe”?' };
    const dialog = await screen.findByRole('dialog', question);
    await expect(dialog).toHaveAccessibleDescription(
      /3 transactions\s*1 recurring transaction\s*This can't be undone/,
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toHaveFocus(),
    );

    await userEvent.keyboard('{Enter}');
    await dialogRemoved();
    await expect(renamingStore.merge).not.toHaveBeenCalled();
    await expect(save).toHaveFocus();
    await expect(name).toHaveValue(' rewe');
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'There is already a payee called “Rewe”. Choose a different name or merge the two payees.',
    );

    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog', question);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent(
        'One of the two payees has been changed in the meantime, so nothing was merged.',
      ),
    );
    await expect(renamingStore.merge).toHaveBeenCalledExactlyOnceWith(
      listed,
      rewe,
    );
    await expect(screen.queryByRole('dialog')).toBeNull();
    await expect(name).toHaveValue(' rewe');
    await expect(save).toHaveFocus();
  },
});

export const MissingFromApi = meta.story({
  decorators: withApi,
  beforeEach: ({ msw }) => {
    msw.use(listHandler(), getGetPayeeMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Payee not found' }),
    ).toBeVisible();
  },
});
