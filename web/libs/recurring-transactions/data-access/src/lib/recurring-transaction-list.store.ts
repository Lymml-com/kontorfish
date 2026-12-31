import { computed } from '@angular/core';
import {
  ListedRecurringTransaction,
  ListRecurringTransactionsParams,
  listRecurringTransactionsResource,
} from '@kontorfish/recurring-transactions/api-client';
import {
  currentValueOf,
  injectLoadOptions,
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
import { withoutMissing } from './loading';

export type RecurringTransaction = ListedRecurringTransaction;

/** The recurring transactions of the User's Workspace. */
export const RecurringTransactionListStore = signalStore(
  // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
  withState({
    _params: undefined as ListRecurringTransactionsParams | undefined,
  }),
  withProps(({ _params }) => ({
    _list: listRecurringTransactionsResource(_params, injectLoadOptions()),
  })),
  withComputed(({ _list }) => ({
    status: computed(() => withoutMissing(statusOf(_list))),
    recurringTransactions: computed(
      (): RecurringTransaction[] =>
        currentValueOf(_list)?.recurringTransactions ?? [],
    ),
  })),
  withMethods((store) => {
    const load = () => patchState(store, { _params: {} });
    return {
      /** Loads the list for its page, without showing an earlier one. */
      load,
      /** For leaving the page: forgets the list, which may be another User's by the next visit. */
      unload: () => patchState(store, { _params: undefined }),
      /** For a list that was opened before a save or a deletion was finished. */
      loadIfShown: () => {
        if (store._params()) load();
      },
    };
  }),
);
