import { computed, inject } from '@angular/core';
import {
  CreateRecurringTransactionRequest,
  EditRecurringTransactionRequest,
  getRecurringTransactionResource,
  GetRecurringTransactionResponse,
  ListAccountsParams,
  listAccountsResource,
  ListedAccount,
  ListPayeesParams,
  listPayeesResource,
  NamedPayee,
  RecurringTransactionsService,
} from '@kontorfish/recurring-transactions/api-client';
import {
  choicesInCurrencyOf,
  currentValueOf,
  editErrorsOf,
  injectInTimeZone,
  LoadStatus,
  Opened,
  readInputErrors,
  refreshingPayees,
  saveErrorsOf,
  saveTimeoutMs,
  SavingError,
  statusOf,
  toOpened,
  UnknownPayeeError,
  withSaving,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  type,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { injectLoadOptions, withoutMissing } from './loading';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';
import { RecurringTransactionPageStore } from './recurring-transaction-page.store';

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewRecurringTransaction = Omit<
  CreateRecurringTransactionRequest,
  'timeZone'
>;

/** One that can be edited, with its Account. */
export type OpenedRecurringTransaction = GetRecurringTransactionResponse;

/**
 * Replaces everything that was saved, unless it has changed since the `version` that was opened. The amount is as in
 * `NewRecurringTransaction`.
 */
export type RecurringTransactionChanges = EditRecurringTransactionRequest;

/**
 * The changes weren't saved, because the User first has to choose which transactions they apply to (`applyTo`): this many
 * exist already.
 */
export interface ApplyToNeeded {
  transactionCount: number;
}

/** An Account to choose in the form. */
export type AccountChoice = Pick<ListedAccount, 'id' | 'name' | 'currency'>;

/** Why a recurring transaction wasn't saved. */
export type RecurringTransactionsError = SavingError | UnknownPayeeError;

/** The forms to set up a recurring transaction and to edit one. */
export const RecurringTransactionsStore = signalStore(
  withState({
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _accountsParams: undefined as ListAccountsParams | undefined,
    _payeesParams: undefined as ListPayeesParams | undefined,
    _opened: undefined as Opened | undefined,
  }),
  withProps(({ _accountsParams, _payeesParams, _opened }) => {
    const options = injectLoadOptions();
    return {
      _api: inject(RecurringTransactionsService),
      _inTimeZone: injectInTimeZone(),
      _accounts: listAccountsResource(_accountsParams, options),
      _payees: listPayeesResource(_payeesParams, options),
      _recurringTransaction: getRecurringTransactionResource(
        computed(() => _opened()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _opened();
            return options.request(request);
          },
        },
      ),
    };
  }),
  withComputed(({ _accounts, _payees }) => ({
    formStatus: computed(() => withoutMissing(statusOf(_accounts))),
    /** Every Account that can be chosen. */
    formAccounts: computed(
      (): AccountChoice[] => currentValueOf(_accounts)?.accounts ?? [],
    ),
    /**
     * The payees in the Workspace of the form's Accounts, most recently used first. `null` while they load
     * and if they couldn't be loaded, which doesn't keep a form from opening.
     */
    payees: computed(
      (): readonly NamedPayee[] | null =>
        currentValueOf(_payees)?.payees ?? null,
    ),
  })),
  withComputed(({ _recurringTransaction, formStatus, formAccounts }) => {
    const openedStatus = computed((): LoadStatus => {
      const status = statusOf(_recurringTransaction);
      return status === 'loaded' ? formStatus() : status;
    });
    /** The recurring transaction whose form is open. */
    const opened = computed((): OpenedRecurringTransaction | undefined =>
      openedStatus() === 'loaded'
        ? currentValueOf(_recurringTransaction)
        : undefined,
    );
    return {
      openedStatus,
      opened,
      /** The Accounts that the opened one can belong to or make transfers with: those with its currency. */
      openedAccounts: computed((): AccountChoice[] => {
        const { account, otherAccount } = opened() ?? {};
        const choices = choicesInCurrencyOf(account, formAccounts());
        // Without its other Account, the form couldn't show it, and saving would remove it.
        return account && otherAccount
          ? choicesInCurrencyOf(
              { ...otherAccount, currency: account.currency },
              choices,
            )
          : choices;
      }),
    };
  }),
  withMethods(
    (
      _store,
      list = inject(RecurringTransactionListStore),
      page = inject(RecurringTransactionPageStore),
    ) => ({
      _loadIfShown: () => {
        list.loadIfShown();
        page.loadIfShown();
      },
    }),
  ),
  withSaving({ ownError: type<UnknownPayeeError>() }),
  withMethods((store) => {
    /** Loads the Accounts and payees for the form, which must not show why an earlier one failed. */
    const openForm = () => {
      patchState(store, { _accountsParams: {}, _payeesParams: {} });
      store._clearErrors();
    };
    const loadPayees = () => patchState(store, { _payeesParams: {} });
    return {
      openForm,
      /** Resolves to whether the recurring transaction was saved. */
      create: (
        accountId: string,
        recurringTransaction: NewRecurringTransaction,
      ): Promise<boolean> =>
        store._save(
          store._inTimeZone((timeZone) =>
            store._api.createRecurringTransaction(
              accountId,
              { ...recurringTransaction, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
          refreshingPayees(
            recurringTransaction.payeeId,
            loadPayees,
            saveErrorsOf,
          ),
        ),
      /** Loads a recurring transaction and the Accounts and payees for its form. */
      openRecurringTransaction: (id: string) => {
        patchState(store, { _opened: toOpened(id) });
        openForm();
      },
      /** Resolves to whether the changes were saved, or to what has to be chosen first, which is no error. */
      edit: async (
        id: string,
        changes: RecurringTransactionChanges,
      ): Promise<boolean | ApplyToNeeded> => {
        let needed: ApplyToNeeded | undefined;
        const saved = await store._save(
          store._api.editRecurringTransaction(id, changes, {
            timeout: saveTimeoutMs,
          }),
          refreshingPayees(changes.payeeId, loadPayees, (error) => {
            needed = applyToNeededBy(error);
            return needed ? [] : editErrorsOf(error);
          }),
        );
        return needed ?? saved;
      },
    };
  }),
);

function applyToNeededBy(error: unknown): ApplyToNeeded | undefined {
  const count = readInputErrors(error)?.find(
    ({ code }) => code === 'applyTo.missing',
  )?.params?.['count'];
  return typeof count === 'number' ? { transactionCount: count } : undefined;
}
