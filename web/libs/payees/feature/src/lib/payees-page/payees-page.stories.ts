import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import {
  getListPayeesWithMentionsMockHandler,
  getListPayeesWithMentionsMockHandler404,
} from '@kontorfish/payees/api-client/mocks';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { expect } from 'storybook/test';
import { PayeesPage } from './payees-page';

const meta = preview.meta({
  title: 'Payees/PayeesPage',
  component: PayeesPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideApi(),
        provideTranslations(() => 'en', sharedTranslations, payeesTranslations),
      ],
    }),
    moduleMetadata({ providers: [PayeesStore] }),
  ],
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const RecoversFromApiFailure = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(getListPayeesWithMentionsMockHandler404());
  },
  play: async ({ canvas, msw, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Your payees couldn't be loaded.",
    );

    msw.use(
      getListPayeesWithMentionsMockHandler({
        payees: [
          {
            id: '1',
            name: 'Rewe',
            transactionCount: 3,
            recurringTransactionCount: 0,
            version: 1,
          },
          {
            id: '2',
            name: 'Gym',
            transactionCount: 0,
            recurringTransactionCount: 1,
            version: 2,
          },
        ],
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await canvas.findByRole('table');
    await expect(
      canvas.getAllByRole('row').map((row) => row.textContent?.trim()),
    ).toEqual([
      expect.stringMatching(/^Name/),
      expect.stringMatching(/^Gym\s*0\s*1$/),
      expect.stringMatching(/^Rewe\s*3\s*0$/),
    ]);
  },
});
