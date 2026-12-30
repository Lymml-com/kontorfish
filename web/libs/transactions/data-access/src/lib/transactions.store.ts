import { computed } from '@angular/core';
import {
  choicesForSaved,
  currentValueOf,
  injectLoadOptions,
  refreshingPayees,
  saveTimeoutMs,
  UnknownPayeeError,
} from '@kontorfish/shared/data-access';
import {
  CreateTransactionRequest,
  EditTransactionRequest,
  ListPayeesParams,
  listPayeesResource,
  NamedPayee,
} from '@kontorfish/transactions/api-client';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { AccountChoice, withAccountChoice } from './account-choice';
import {
  DeletesOtherSideError,
  saveErrorsOf,
  transactionEditErrorsOf,
  withTransactionSaving,
} from './saving';
import { ShownTransaction } from './transaction-page.store';

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewTransaction = Omit<CreateTransactionRequest, 'timeZone'>;

/**
 * Replaces everything that was saved, unless it has changed since the `version` that was opened, or the other side of a
 * transfer since `otherVersion`. The amount is as in `NewTransaction`; the other side gets the opposite one. For a transfer,
 * another `otherAccountId` moves the other side, and none deletes it, which needs `acceptOtherSideDeletion`.
 */
export type TransactionChanges = Omit<EditTransactionRequest, 'timeZone'>;

/**
 * The forms to record and edit an expense, income or transfer, with the Accounts it can belong to and the payees to
 * suggest.
 */
export const TransactionsStore = signalStore(
  withState({
    // A new object is a new request.
    _payeesParams: undefined as ListPayeesParams | undefined,
  }),
  withAccountChoice(),
  withTransactionSaving<DeletesOtherSideError | UnknownPayeeError>(),
  withProps(({ _payeesParams }) => ({
    _payees: listPayeesResource(_payeesParams, injectLoadOptions()),
  })),
  withComputed(({ _payees }) => ({
    /**
     * The payees in the Workspace of the form's Accounts, most recently used first. `null` while they load
     * and if they couldn't be loaded, which doesn't keep a form from opening.
     */
    payees: computed(
      (): readonly NamedPayee[] | null =>
        currentValueOf(_payees)?.payees ?? null,
    ),
  })),
  withMethods((store) => ({
    _refreshPayeesFor: <E extends { reason: string }>(
      { payeeId }: { payeeId?: string | null },
      errorsOf: (error: unknown) => E[],
    ) =>
      refreshingPayees(
        payeeId,
        () => patchState(store, { _payeesParams: {} }),
        errorsOf,
      ),
  })),
  withMethods((store) => ({
    /**
     * Loads the Accounts and payees for a form, which must not show why an earlier transaction wasn't saved. The form is
     * `missing` if it is opened for an Account that isn't among them.
     */
    openForm: (accountId?: string) => {
      store._loadAccounts(accountId);
      patchState(store, { _payeesParams: {} });
      store._clearErrors();
    },
    /** Resolves to whether the transaction was saved. */
    record: (
      accountId: string,
      transaction: NewTransaction,
    ): Promise<boolean> =>
      store._save(
        store._inTimeZone((timeZone) =>
          store._api.createTransaction(
            accountId,
            { ...transaction, timeZone },
            { timeout: saveTimeoutMs },
          ),
        ),
        store._refreshPayeesFor(transaction, saveErrorsOf),
      ),
    /**
     * The Accounts that a saved transaction and, if it is a transfer, its other side can belong to: those with its
     * currency.
     */
    accountsFor: (
      saved: Pick<ShownTransaction, 'account' | 'otherAccount'>,
    ): AccountChoice[] => choicesForSaved(saved, store.formAccounts()),
    /** Resolves to whether the changes were saved. */
    edit: (id: string, changes: TransactionChanges): Promise<boolean> =>
      store._save(
        store._inTimeZone((timeZone) =>
          store._api.editTransaction(
            id,
            { ...changes, timeZone },
            { timeout: saveTimeoutMs },
          ),
        ),
        store._refreshPayeesFor(changes, transactionEditErrorsOf),
      ),
  })),
);
