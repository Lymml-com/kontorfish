import { computed, inject } from '@angular/core';
import {
  getRecurringTransactionResource,
  GetRecurringTransactionResponse,
  RecurringTransactionsService,
} from '@kontorfish/recurring-transactions/api-client';
import {
  Opened,
  saveTimeoutMs,
  statusOf,
  toOpened,
  withSaving,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { injectLoadOptions } from './loading';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';

/** A recurring transaction with its Account. */
export type ShownRecurringTransaction = GetRecurringTransactionResponse;

/** `outdated`: it had changed, so it wasn't deleted, and what is shown is its current state. */
export type DeletionError = 'notDeleted' | 'maybeDeleted' | 'outdated';

/** A recurring transaction's page: its details, and deleting it. */
export const RecurringTransactionPageStore = signalStore(
  withState({ _shown: undefined as Opened | undefined }),
  withProps(({ _shown }) => {
    const options = injectLoadOptions();
    return {
      _api: inject(RecurringTransactionsService),
      _recurringTransaction: getRecurringTransactionResource(
        computed(() => _shown()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _shown();
            return options.request(request);
          },
        },
      ),
    };
  }),
  withMethods((_store, list = inject(RecurringTransactionListStore)) => ({
    _loadIfShown: () => list.loadIfShown(),
  })),
  withSaving(),
  withComputed(({ _recurringTransaction, saving, errors }) => {
    const isReloading = computed(
      () => _recurringTransaction.status() === 'reloading',
    );
    return {
      status: computed(() => statusOf(_recurringTransaction)),
      /** The one whose page is open. It stays while `reload` runs. */
      recurringTransaction: computed(
        (): ShownRecurringTransaction | undefined =>
          _recurringTransaction.hasValue()
            ? _recurringTransaction.value()
            : undefined,
      ),
      /** While it is being deleted or loaded again, so it can't be edited or deleted now. */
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
    /** Loads a recurring transaction's page, without showing an earlier one. */
    load: (id: string) => {
      patchState(store, { _shown: toOpened(id) });
      store._clearErrors();
    },
    /** Loads the current state of the open page, which stays until then, so that its buttons keep the focus. */
    reload: () => {
      store._recurringTransaction.reload();
    },
    /** For leaving the page: forgets what it shows, which may be another User's by the next visit. */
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
      if (shown && !store._recurringTransaction.reload()) {
        patchState(store, { _shown: { ...shown } });
      }
    },
  })),
  withMethods((store) => ({
    /**
     * Resolves to whether the recurring transaction is gone, also if it already was. If it has changed since it was
     * loaded, nothing is deleted, and the page loads its current state.
     */
    delete: async ({
      id,
      version,
    }: Pick<ShownRecurringTransaction, 'id' | 'version'>): Promise<boolean> => {
      const isGone = await store._remove(
        store._api.deleteRecurringTransaction(
          id,
          { version },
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
