import { computed } from '@angular/core';
import {
  choicesInCurrencyOf,
  currentValueOf,
  injectRenderedAddress,
  isOutdated,
  LoadStatus,
  loadTimeoutMs,
  Opened,
  saveTimeoutMs,
  statusOf,
  toOpened,
} from '@kontorfish/shared/data-access';
import {
  CreateTransactionRequest,
  EditTransactionRequest,
  getTransactionResource,
  GetTransactionResponse,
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
  editErrorsOf,
  saveErrorsOf,
  TransactionsError,
  withTransactionSaving,
} from './saving';

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewTransaction = Omit<CreateTransactionRequest, 'timeZone'>;

/** An expense or income that can be edited, with its Account. */
export type OpenedTransaction = GetTransactionResponse;

/**
 * Replaces everything that was saved, unless it has changed since the `version` that was opened. The amount is as in
 * `NewTransaction`.
 */
export type TransactionChanges = Omit<EditTransactionRequest, 'timeZone'>;

/** The transaction has changed since it was opened, so it was neither saved nor deleted. */
interface OutdatedError {
  reason: 'outdated';
}

/** Says so if the transaction is outdated, and otherwise what `errorsOf` says. */
function unlessOutdated(
  errorsOf: (error: unknown) => TransactionsError[],
): (error: unknown) => (TransactionsError | OutdatedError)[] {
  return (error) =>
    isOutdated(error) ? [{ reason: 'outdated' }] : errorsOf(error);
}

/** The forms to record, edit and delete an expense or income, with the Accounts it can belong to. */
export const TransactionsStore = signalStore(
  withState({
    _opened: undefined as Opened | undefined,
    /** The Account that the page's address names, which must be the transaction's. */
    _openedIn: undefined as string | undefined,
  }),
  withAccountChoice(),
  withTransactionSaving<OutdatedError>(),
  withProps(({ _opened }) => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _transaction: getTransactionResource(
        computed(() => _opened()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _opened();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withComputed(({ _transaction, _openedIn, _accountsStatus, formAccounts }) => {
    const openedStatus = computed((): LoadStatus => {
      const status = statusOf(_transaction);
      if (status !== 'loaded') return status;
      // As for another User's transaction: the address must not reveal that it exists.
      const isElsewhere =
        currentValueOf(_transaction)?.account.id !== _openedIn();
      return isElsewhere ? 'missing' : _accountsStatus();
    });
    /** The transaction whose form is open. */
    const opened = computed((): OpenedTransaction | undefined =>
      openedStatus() === 'loaded' ? currentValueOf(_transaction) : undefined,
    );
    return {
      openedStatus,
      opened,
      /** The Accounts that the opened transaction can belong to: those with its currency. */
      openedAccounts: computed((): AccountChoice[] =>
        choicesInCurrencyOf(opened()?.account, formAccounts()),
      ),
    };
  }),
  withMethods((store) => ({
    /**
     * Loads the Accounts for the form for a new transaction, which must not show why an earlier one failed. The form
     * is `missing` if it is opened for an Account that isn't among them.
     */
    openForm: (accountId?: string) => {
      store._loadAccounts(accountId);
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
        saveErrorsOf,
      ),
    /**
     * Loads a transaction and the Accounts for its form, which must not show why an earlier one failed. It is `missing`
     * if it doesn't belong to the Account that the page's address names.
     */
    openTransaction: (accountId: string, id: string) => {
      patchState(store, { _opened: toOpened(id), _openedIn: accountId });
      store._loadAccounts();
      store._clearErrors();
    },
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
        unlessOutdated(editErrorsOf),
      ),
    /**
     * Resolves to whether the transaction is gone, also if it already was. `version` is that of the opened transaction.
     */
    delete: (id: string, version: number): Promise<boolean> =>
      store._remove(
        store._api.deleteTransaction(
          id,
          { version },
          { timeout: saveTimeoutMs },
        ),
        unlessOutdated(() => [{ reason: 'notDeleted' }]),
      ),
  })),
);
