import { computed, inject } from '@angular/core';
import {
  currentValueOf,
  injectRenderedAddress,
  loadTimeoutMs,
  Opened,
  statusOf,
  TIME_ZONE,
  toOpened,
  transactionSections,
} from '@kontorfish/shared/data-access';
import {
  ListedTransaction,
  listTransactionsResource,
  TransactionsAccount,
  TransactionsService,
} from '@kontorfish/transactions/api-client';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

export type Transaction = ListedTransaction;

/** An Account's page: the Account with its balances, and its transactions in two sections that load in parts. */
export const AccountPageStore = signalStore(
  withState({ _listed: undefined as Opened | undefined }),
  withProps(({ _listed }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    return {
      // The resource keeps server-side rendering waiting until the API has answered.
      _list: listTransactionsResource(
        computed(() => _listed()?.id),
        // It decides which day is today, so the list is loaded again when it changes.
        computed(() => ({ timeZone: timeZone() })),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _listed();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withComputed(({ _list }) => ({
    status: computed(() => statusOf(_list)),
    /** The Account whose page is open, with its balances. */
    account: computed(
      (): TransactionsAccount | undefined => currentValueOf(_list)?.account,
    ),
  })),
  withProps(({ _listed, _list }) => {
    const api = inject(TransactionsService);
    return transactionSections(
      computed(() => currentValueOf(_list)),
      (after) =>
        api.listMoreTransactions(
          _listed()?.id ?? '',
          { after },
          { timeout: loadTimeoutMs },
        ),
    );
  }),
  withMethods((store) => ({
    /** Loads an Account's page, without showing an earlier one. */
    load: (accountId: string) =>
      patchState(store, { _listed: toOpened(accountId) }),
    /** For leaving the Account's page: forgets it, because it may be another User's by the next visit. */
    unload: () => patchState(store, { _listed: undefined }),
    /** After saving: for a page that was opened before the save was finished. */
    loadIfShown: () => {
      const listed = store._listed();
      if (listed) patchState(store, { _listed: { ...listed } });
    },
  })),
);
