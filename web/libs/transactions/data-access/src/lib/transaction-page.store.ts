import { computed, inject } from '@angular/core';
import {
  injectRenderedAddress,
  loadTimeoutMs,
  Opened,
  saveTimeoutMs,
  statusOf,
  toOpened,
  withSaving,
} from '@kontorfish/shared/data-access';
import {
  getTransactionResource,
  GetTransactionResponse,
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
import { AccountPageStore } from './account-page.store';

/** An expense, income or one side of a transfer, with its Account. */
export type OrdinaryTransaction = GetTransactionResponse & {
  type: 'ordinary';
  title: string;
};

/** An Account's starting balance. */
export type OpeningTransaction = GetTransactionResponse & {
  type: 'opening';
  title: null;
};

export type ShownTransaction = OrdinaryTransaction | OpeningTransaction;

/** `outdated`: it had changed, so it wasn't deleted, and what is shown is its current state. */
export type DeletionError = 'notDeleted' | 'maybeDeleted' | 'outdated';

/** A transaction's page: its details, and deleting it. */
export const TransactionPageStore = signalStore(
  withState({ _shown: undefined as Opened | undefined }),
  withProps(({ _shown }) => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _api: inject(TransactionsService),
      _transaction: getTransactionResource(
        computed(() => _shown()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _shown();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withMethods((_store, accountPage = inject(AccountPageStore)) => ({
    _loadIfShown: () => accountPage.loadIfShown(),
  })),
  withSaving(),
  withComputed(({ _transaction, saving, errors }) => {
    const isReloading = computed(() => _transaction.status() === 'reloading');
    return {
      status: computed(() => statusOf(_transaction)),
      /** The transaction whose page is open. It stays while `reload` runs. */
      transaction: computed((): ShownTransaction | undefined =>
        // The API's contract can't express that the title depends on the type.
        _transaction.hasValue()
          ? (_transaction.value() as ShownTransaction)
          : undefined,
      ),
      /** While it is being deleted or loaded again, so it can't be deleted now. */
      busy: computed(() => saving() || isReloading()),
      /** Why the last attempt to delete it failed. Not before the state that it is about is shown. */
      deletionError: computed((): DeletionError | null => {
        const reason = isReloading() ? undefined : errors()[0]?.reason;
        return reason === 'notDeleted' ||
          reason === 'maybeDeleted' ||
          reason === 'outdated'
          ? reason
          : null;
      }),
    };
  }),
  withMethods((store) => ({
    /** Loads a transaction's page, without showing an earlier one. */
    load: (id: string) => {
      patchState(store, { _shown: toOpened(id) });
      store._clearErrors();
    },
    /** Loads the current state of the open page, which stays until then, so that its buttons keep the focus. */
    reload: () => {
      store._transaction.reload();
    },
    /** For leaving the page: forgets the transaction, which may be another User's by the next visit. */
    unload: () => {
      patchState(store, { _shown: undefined });
      store._clearErrors();
    },
    /** For editing it, after which why it wasn't deleted no longer matters. */
    forgetDeletion: () => store._clearErrors(),
    /** After saving, for the page that is open by then. What it shows stays until then, like for `reload`. */
    loadIfShown: () => {
      const shown = store._shown();
      // A request that is still running may have been answered before the save, so it is sent again.
      if (shown && !store._transaction.reload()) {
        patchState(store, { _shown: { ...shown } });
      }
    },
  })),
  withMethods((store) => ({
    /**
     * Resolves to whether the transaction is gone, also if it already was. If it is a transfer, the other side is gone,
     * too. If it has changed since it was loaded, nothing is deleted, and the page loads its current state.
     */
    delete: async ({
      id,
      type,
      account,
      version,
      otherVersion,
    }: ShownTransaction): Promise<boolean> => {
      const isGone = await store._remove(
        type === 'opening'
          ? store._api.deleteStartingBalance(
              account.id,
              { version },
              { timeout: saveTimeoutMs },
            )
          : store._api.deleteTransaction(
              id,
              { version, otherVersion: otherVersion ?? undefined },
              { timeout: saveTimeoutMs },
            ),
      );
      if (store.errors().some(({ reason }) => reason === 'outdated')) {
        store.reload();
      }
      return isGone;
    },
  })),
);
