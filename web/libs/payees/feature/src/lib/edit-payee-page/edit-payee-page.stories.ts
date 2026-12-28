import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetPayeeMockHandler,
  getGetPayeeMockHandler404,
  getListPayeesWithMentionsMockHandler,
  getMergePayeesMockHandler409,
  getRenamePayeeMockHandler409,
} from '@kontorfish/payees/api-client/mocks';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect, waitFor, within } from 'storybook/test';
import { EditPayeePage } from './edit-payee-page';

const params = { payeeId: '1' };

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
const meta = preview.meta({
  title: 'Payees/EditPayeePage',
  component: EditPayeePage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideApi(),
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
    moduleMetadata({ providers: [PayeesStore] }),
  ],
});

const payee = { id: '1', name: 'Rwe', version: 7 };
/** Has to come before the handler for one payee, whose address also matches the list's. */
const listHandler = () =>
  getListPayeesWithMentionsMockHandler({
    payees: [
      { ...payee, transactionCount: 3, recurringTransactionCount: 1 },
      {
        id: '2',
        name: 'Rewe',
        transactionCount: 5,
        recurringTransactionCount: 0,
        version: 8,
      },
    ],
  });

/** The page says so and keeps what was entered. */
export const ChangedMeanwhile = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      listHandler(),
      getGetPayeeMockHandler(payee),
      getRenamePayeeMockHandler409(),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const name = await canvas.findByLabelText('Name');
    await expect(name).toHaveValue('Rwe');
    await userEvent.clear(name);
    await userEvent.type(name, 'Rewe');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This payee has been changed in the meantime',
    );
    await expect(name).toHaveValue('Rewe');
  },
});

/** Cancelled first, then confirmed. Someone else has changed one of the payees. */
export const Merge = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      listHandler(),
      getGetPayeeMockHandler(payee),
      getMergePayeesMockHandler409(),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const choice = await canvas.findByLabelText('Payee to keep');
    await expect(
      canvas.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Choose a payee', 'Rewe']);
    await userEvent.selectOptions(choice, 'Rewe');
    const merge = canvas.getByRole('button', { name: 'Merge into…' });
    await userEvent.click(merge);
    const question = { name: 'Merge “Rwe” into “Rewe”?' };
    const dialog = await canvas.findByRole('dialog', question);
    await expect(dialog).toHaveTextContent(
      /3 transactions\s*1 recurring transaction\s*This can't be undone/,
    );

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(merge).toHaveFocus();
    await expect(choice).toHaveValue('2');
    await expect(canvas.queryByRole('alert')).toBeNull();

    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('dialog', question);
    await userEvent.click(canvas.getByRole('button', { name: 'Merge' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'One of the two payees has been changed in the meantime, so nothing was merged.',
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(choice).toHaveValue('2');
  },
});

export const MissingFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(listHandler(), getGetPayeeMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Payee not found' }),
    ).toBeVisible();
  },
});
