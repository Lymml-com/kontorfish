import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import {
  getGetPayeeMockHandler,
  getGetPayeeMockHandler404,
  getRenamePayeeMockHandler409,
} from '@kontorfish/payees/api-client/mocks';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { of } from 'rxjs';
import { expect } from 'storybook/test';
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

/** The page says so and keeps what was entered. */
export const ChangedMeanwhile = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      getGetPayeeMockHandler({ id: '1', name: 'Rwe', version: 7 }),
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

export const MissingFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(getGetPayeeMockHandler404());
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Payee not found' }),
    ).toBeVisible();
  },
});
