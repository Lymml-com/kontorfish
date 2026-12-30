import { inject } from '@angular/core';
import {
  getRecurringTransactionResource,
  GetRecurringTransactionResponse,
  RecurringTransactionsService,
} from '@kontorfish/recurring-transactions/api-client';
import { saveTimeoutMs, withDetailsPage } from '@kontorfish/shared/data-access';
import {
  signalStore,
  withComputed,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { RecurringTransactionListStore } from './recurring-transaction-list.store';

/** A recurring transaction with its Account. */
export type ShownRecurringTransaction = GetRecurringTransactionResponse;

/** A recurring transaction's page: its details, and deleting it. */
export const RecurringTransactionPageStore = signalStore(
  withProps(() => ({ _api: inject(RecurringTransactionsService) })),
  withMethods((_store, list = inject(RecurringTransactionListStore)) => ({
    _loadIfShown: () => list.loadIfShown(),
  })),
  withDetailsPage((id, options) =>
    getRecurringTransactionResource(id, options),
  ),
  withComputed(({ _details }) => ({
    /** The one whose page is open. It stays while its current state loads. */
    recurringTransaction: _details,
  })),
  withMethods((store) => ({
    /**
     * Resolves to whether the recurring transaction is gone, also if it already was. If it has changed since it was
     * loaded, nothing is deleted, and the page loads its current state.
     */
    delete: ({
      id,
      version,
    }: Pick<ShownRecurringTransaction, 'id' | 'version'>): Promise<boolean> =>
      store._delete(
        store._api.deleteRecurringTransaction(
          id,
          { version },
          { timeout: saveTimeoutMs },
        ),
      ),
  })),
);
