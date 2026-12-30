import { HttpResourceRef } from '@angular/common/http';
import { inject } from '@angular/core';
import { saveTimeoutMs, withDetailsPage } from '@kontorfish/shared/data-access';
import {
  getTransactionResource,
  GetTransactionResponse,
  TransactionsService,
} from '@kontorfish/transactions/api-client';
import {
  signalStore,
  withComputed,
  withMethods,
  withProps,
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

/** A transaction's page: its details, and deleting it. */
export const TransactionPageStore = signalStore(
  withProps(() => ({ _api: inject(TransactionsService) })),
  withMethods((_store, accountPage = inject(AccountPageStore)) => ({
    _loadIfShown: () => accountPage.loadIfShown(),
  })),
  withDetailsPage(
    (id, options) =>
      // The API's contract can't express that the title depends on the type.
      getTransactionResource(id, options) as HttpResourceRef<
        ShownTransaction | undefined
      >,
  ),
  withComputed(({ _details }) => ({
    /** The transaction whose page is open. It stays while its current state loads. */
    transaction: _details,
  })),
  withMethods((store) => ({
    /**
     * Resolves to whether the transaction is gone, also if it already was. If it is a transfer, the other side is gone,
     * too. If it has changed since it was loaded, nothing is deleted, and the page loads its current state.
     */
    delete: ({
      id,
      type,
      account,
      version,
      otherVersion,
    }: ShownTransaction): Promise<boolean> =>
      store._delete(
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
      ),
  })),
);
