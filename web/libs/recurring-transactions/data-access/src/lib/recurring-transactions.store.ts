import { computed, inject } from '@angular/core';
import {
  CreateRecurringTransactionRequest,
  ListAccountsParams,
  listAccountsResource,
  ListedAccount,
  ListedRecurringTransaction,
  ListRecurringTransactionsParams,
  listRecurringTransactionsResource,
  RecurringTransactionsService,
} from '@kontorfish/recurring-transactions/api-client';
import {
  currentValueOf,
  injectInTimeZone,
  injectRenderedAddress,
  InputError,
  isOutcomeUnknown,
  loadTimeoutMs,
  readInputErrors,
  saveTimeoutMs,
  statusOf,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { firstValueFrom } from 'rxjs';

export type RecurringTransaction = ListedRecurringTransaction;

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewRecurringTransaction = Omit<
  CreateRecurringTransactionRequest,
  'timeZone'
>;

/** An Account to choose in the form. */
export type AccountChoice = Pick<ListedAccount, 'id' | 'name' | 'currency'>;

/** Why a recurring transaction wasn't saved. */
export type RecurringTransactionsError =
  /** `maybeSaved`: no answer came. Trying again right away could set it up twice. */
  { reason: 'notSaved' | 'maybeSaved' } | InputError;

/** The recurring transactions of the User's Workspace, and the form to set one up. */
export const RecurringTransactionsStore = signalStore(
  withState({
    /** One is being saved; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as RecurringTransactionsError[],
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListRecurringTransactionsParams | undefined,
    _accountsParams: undefined as ListAccountsParams | undefined,
  }),
  withProps(({ _listParams, _accountsParams }) => {
    const atRenderedAddress = injectRenderedAddress();
    const options = {
      request: (request: Parameters<typeof atRenderedAddress>[0]) => ({
        ...atRenderedAddress(request),
        timeout: loadTimeoutMs,
      }),
    };
    return {
      _api: inject(RecurringTransactionsService),
      _inTimeZone: injectInTimeZone(),
      _list: listRecurringTransactionsResource(_listParams, options),
      _accounts: listAccountsResource(_accountsParams, options),
    };
  }),
  withComputed(({ _list, _accounts }) => ({
    status: computed(() => withoutMissing(statusOf(_list))),
    recurringTransactions: computed(
      (): RecurringTransaction[] =>
        currentValueOf(_list)?.recurringTransactions ?? [],
    ),
    formStatus: computed(() => withoutMissing(statusOf(_accounts))),
    /** Every Account that can be chosen. */
    formAccounts: computed(
      (): AccountChoice[] => currentValueOf(_accounts)?.accounts ?? [],
    ),
  })),
  withMethods((store) => {
    const load = () => patchState(store, { _listParams: {} });
    /** For a list that was opened before the save was finished. */
    const loadIfShown = () => {
      if (store._listParams()) load();
    };
    return {
      /** Loads the list for its page, without showing an earlier one. */
      load,
      /** For leaving the list's page: forgets the list, which may be another User's by the next visit. */
      unload: () => patchState(store, { _listParams: undefined }),
      /** Loads the Accounts for the form, which must not show why an earlier one failed. */
      openForm: () => patchState(store, { _accountsParams: {}, errors: [] }),
      /** Resolves to whether the recurring transaction was saved. */
      create: async (
        accountId: string,
        recurringTransaction: NewRecurringTransaction,
      ): Promise<boolean> => {
        const errors: RecurringTransactionsError[] = [];
        patchState(store, { saving: true, errors });
        try {
          await firstValueFrom(
            store._inTimeZone((timeZone) =>
              store._api.createRecurringTransaction(
                accountId,
                { ...recurringTransaction, timeZone },
                { timeout: saveTimeoutMs },
              ),
            ),
          );
          loadIfShown();
          return true;
        } catch (error) {
          const unknown = isOutcomeUnknown(error);
          if (unknown) loadIfShown();
          // Opening a form replaces the array, and that form must not show why an earlier one failed.
          if (store.errors() === errors) {
            patchState(store, {
              errors: unknown
                ? [{ reason: 'maybeSaved' }]
                : (readInputErrors(error) ?? [{ reason: 'notSaved' }]),
            });
          }
          return false;
        } finally {
          patchState(store, { saving: false });
        }
      },
    };
  }),
);

/** For a whole list, which can't be missing: the API answers 404 only if the User has no Workspace of their own. */
function withoutMissing(status: ReturnType<typeof statusOf>) {
  return status === 'missing' ? 'failed' : status;
}
