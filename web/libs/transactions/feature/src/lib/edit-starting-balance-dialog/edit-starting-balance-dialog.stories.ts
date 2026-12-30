import {
  clickOutside,
  dialogsClosed,
  openDialog,
  pressEscape,
} from '#storybook/dialogs';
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
import { expect, fn, screen, waitFor, within } from 'storybook/test';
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
    const { button, dialog, form } = await openDialog(
      context,
      'Correct starting balance',
    );
    await expect(dialog).toHaveAccessibleDescription('Wallet');
    const amount = form.getByLabelText('Amount');
    await expect(amount).toHaveValue('100.00');
    await expect(form.getByLabelText('Date')).toHaveValue('2026-12-01');

    await userEvent.clear(amount);
    await userEvent.type(amount, '-50');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await dialogsClosed();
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
    const cancel = (form: Awaited<ReturnType<typeof openDialog>>['form']) =>
      userEvent.click(form.getByRole('button', { name: 'Cancel' }));
    const { button, form: unchanged } = await openDialog(
      context,
      'Correct starting balance',
    );
    await cancel(unchanged);
    await dialogsClosed();
    await expect(button).toHaveFocus();

    for (const [label, value] of [
      ['Amount', '20'],
      ['Date', '2026-11-30'],
    ]) {
      const { form } = await openDialog(context, 'Correct starting balance');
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
      await dialogsClosed();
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
    const { button, form } = await openDialog(
      context,
      'Correct starting balance',
    );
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
    await dialogsClosed();
    await expect(await canvas.findByText(/^€\s700\.00$/)).toBeVisible();
    await expect(button).toHaveFocus();

    const { form: again } = await openDialog(
      context,
      'Correct starting balance',
    );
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
    const { button, dialog, form } = await openDialog(
      context,
      'Correct starting balance',
    );
    const date = form.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-05');
    const save = form.getByRole('button', { name: 'Save' });
    const name = 'Start the Account after some of its transactions?';

    await userEvent.click(save);
    await screen.findByRole('dialog', { name });
    await pressEscape();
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
    await dialogsClosed();
    await expect(sent).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-12-05', acceptBeforeStart: true }),
    );
    await expect(button).toHaveFocus();
  },
});

/** Once the dialog is closed, the page shows whether it was saved. */
export const MaybeSavedFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.put('*/api/accounts/:accountId/starting-balance', () => {
        current = { ...opening, amount: 70000, version: 8 };
        return HttpResponse.error();
      }),
    );
  },
  play: async (context) => {
    const { canvas, userEvent } = context;
    const { button, form } = await openDialog(
      context,
      'Correct starting balance',
    );
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    await expect(await form.findByRole('alert')).toHaveTextContent(
      'your changes may have been saved or not. Cancel to see the current state.',
    );

    await userEvent.click(form.getByRole('button', { name: 'Cancel' }));

    await dialogsClosed();
    await expect(await canvas.findByText(/^€\s700\.00$/)).toBeVisible();
    await expect(button).toHaveFocus();
  },
});

export const StaysOpenWhileSavingFromApi = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.put('*/api/accounts/:accountId/starting-balance', async () => {
        sent();
        await delay('infinite');
      }),
    );
  },
  play: async (context) => {
    const { userEvent } = context;
    const { dialog, form } = await openDialog(
      context,
      'Correct starting balance',
    );
    await userEvent.type(form.getByLabelText('Amount'), '1');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toHaveBeenCalledOnce());
    const cancel = form.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(cancel);
    await pressEscape();
    await clickOutside();

    await expect(screen.getAllByRole('dialog')).toEqual([dialog]);
    await expect(dialog).toBeVisible();
  },
});
