import preview from '#storybook/preview';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { FORMAT_LANGUAGE, provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import {
  AccountPageStore,
  OpeningTransaction,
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
import { expect, fireEvent, fn, screen, waitFor, within } from 'storybook/test';
import { TransactionPage } from '../transaction-page/transaction-page';

const opening: OpeningTransaction = {
  id: 'a',
  type: 'opening',
  account: { id: '1', name: 'Wallet', currency: 'EUR' },
  amount: 10000,
  date: '2026-12-01',
  title: null,
  payee: null,
  otherAccount: null,
  otherSide: null,
  description: null,
  recurringTransaction: null,
  version: 7,
  otherVersion: null,
};

/** What the page loads, and what it sent to save. Both are set anew for each story. */
let current: OpeningTransaction;
const sent = fn();

/** Presses the button to correct it and returns it with the dialog. */
async function open({
  canvas,
  userEvent,
}: Pick<StoryContext, 'canvas' | 'userEvent'>) {
  const name = 'Correct starting balance';
  const button = await canvas.findByRole('button', { name });
  await userEvent.click(button);
  const dialog = await screen.findByRole('dialog', { name });
  return { button, dialog, form: within(dialog) };
}

const closed = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

const params = { transactionId: 'a' };

const meta = preview.meta({
  title: 'Transactions/EditStartingBalanceDialog',
  component: TransactionPage,
  decorators: [
    moduleMetadata({
      providers: [
        AccountPageStore,
        TransactionPageStore,
        TransactionsStore,
        StartingBalanceStore,
      ],
    }),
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
  beforeEach: ({ msw }) => {
    current = opening;
    sent.mockClear();
    msw.use(
      http.get('*/api/transactions/:transactionId', async () => {
        await delay(50);
        return HttpResponse.json(current);
      }),
    );
  },
});

/** The button keeps the focus while the new state loads. */
export const SavedFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.put(
        '*/api/accounts/:accountId/starting-balance',
        async ({ request, params }) => {
          sent(params['accountId'], await request.json());
          current = { ...opening, amount: -5000, version: 8 };
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
  },
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { button, dialog, form } = await open(context);
    await expect(dialog).toHaveAccessibleDescription('Wallet');
    const amount = form.getByLabelText('Amount');
    await expect(amount).toHaveValue('100.00');
    await expect(form.getByLabelText('Date')).toHaveValue('2026-12-01');

    await userEvent.clear(amount);
    await userEvent.type(amount, '-50');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await closed();
    await expect(await canvas.findByText(/^-€\s50\.00$/)).toBeVisible();
    await expect(sent).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({
        amount: -5000,
        date: '2026-12-01',
        version: 7,
      }),
    );
    await expect(button).toHaveFocus();
  },
});

export const AsksBeforeDiscarding = meta.story({
  play: async (context) => {
    const { userEvent } = context;
    const cancel = (form: Awaited<ReturnType<typeof open>>['form']) =>
      userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    const { button, form: unchanged } = await open(context);
    await cancel(unchanged);
    await closed();
    await expect(button).toHaveFocus();

    for (const [label, value] of [
      ['Amount', '20'],
      ['Date', '2026-11-30'],
    ]) {
      const { form } = await open(context);
      const field = form.getByLabelText(label);
      await userEvent.clear(field);
      await userEvent.type(field, value);
      const answer = async (name: string) =>
        userEvent.click(
          within(
            await screen.findByRole('dialog', {
              name: 'Discard your changes?',
            }),
          ).getByRole('button', { name }),
        );

      await cancel(form);
      await answer('Keep editing');
      await expect(field).toHaveValue(value);

      await cancel(form);
      await answer('Discard');
      await closed();
    }
  },
});

/** What was entered stays. Once the dialog is closed, the page shows the current state, and correcting it starts from there. */
export const ChangedMeanwhileFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.put('*/api/accounts/:accountId/starting-balance', () => {
        current = { ...opening, amount: 70000, version: 8 };
        return new HttpResponse(null, { status: 409 });
      }),
    );
  },
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { button, form } = await open(context);
    const amount = form.getByLabelText('Amount');
    await userEvent.clear(amount);
    await userEvent.type(amount, '50');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await expect(await form.findByRole('alert')).toHaveTextContent(
      'changed in the meantime, so nothing was saved',
    );
    await expect(amount).toHaveValue('50');

    await userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Discard' }),
    );
    await closed();
    await expect(await canvas.findByText(/^€\s700\.00$/)).toBeVisible();
    await expect(button).toHaveFocus();

    const { form: again } = await open(context);
    await expect(again.queryByRole('alert')).toBeNull();
    await expect(again.getByLabelText('Amount')).toHaveValue('700.00');
  },
});

/** Going back returns to the form as it was filled in. */
export const QuestionOnTopFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.put(
        '*/api/accounts/:accountId/starting-balance',
        async ({ request }) => {
          const body = (await request.json()) as {
            acceptBeforeStart?: boolean;
          };
          sent(body);
          return body.acceptBeforeStart
            ? new HttpResponse(null, { status: 204 })
            : HttpResponse.json(
                {
                  errors: [
                    {
                      pointer: '#/date',
                      code: 'date.beforeStart',
                      params: { start: '2026-12-05' },
                    },
                  ],
                },
                { status: 400 },
              );
        },
      ),
    );
  },
  play: async (context) => {
    const { userEvent } = context;
    const { button, dialog, form } = await open(context);
    const date = form.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-05');
    const save = form.getByRole('button', { name: 'Save' });
    const name = 'Start the Account after some of its transactions?';

    await userEvent.click(save);
    await screen.findByRole('dialog', { name });
    // The CDK reads the `keyCode`.
    await fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
      keyCode: 27,
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name })).toBeNull(),
    );
    await expect(dialog).toBeVisible();
    await expect(date).toHaveValue('2026-12-05');
    await expect(save).toHaveFocus();

    await userEvent.click(save);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save anyway' }),
    );
    await closed();
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-12-05', acceptBeforeStart: true }),
    );
    await expect(button).toHaveFocus();
  },
});
