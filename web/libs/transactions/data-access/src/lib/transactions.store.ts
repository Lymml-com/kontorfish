import { computed } from '@angular/core';
import {
  choicesInCurrencyOf,
  currentValueOf,
  injectRenderedAddress,
  LoadStatus,
  loadTimeoutMs,
  Opened,
  refreshingPayees,
  saveTimeoutMs,
  statusOf,
  toOpened,
  UnknownPayeeError,
} from '@kontorfish/shared/data-access';
import {
  CreateTransactionRequest,
  EditTransactionRequest,
  getTransactionResource,
  GetTransactionResponse,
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

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewTransaction = Omit<CreateTransactionRequest, 'timeZone'>;

/** An expense, income or one side of a transfer, with its Account. */
export type OpenedTransaction = GetTransactionResponse;

/**
 * Replaces everything that was saved, unless it has changed since the `version` that was opened, or the other side of a
 * transfer since `otherVersion`. The amount is as in `NewTransaction`; the other side gets the opposite one. For a transfer,
 * another `otherAccountId` moves the other side, and none deletes it, which needs `acceptOtherSideDeletion`.
 */
export type TransactionChanges = Omit<EditTransactionRequest, 'timeZone'>;

/**
 * The forms to record, edit and delete an expense or income, with the Accounts it can belong to and the payees to
 * suggest.
 */
export const TransactionsStore = signalStore(
  withState({
    _opened: undefined as Opened | undefined,
    /** The Account that the page's address names, which must be the transaction's. */
    _openedIn: undefined as string | undefined,
    // A new object is a new request.
    _payeesParams: undefined as ListPayeesParams | undefined,
  }),
  withAccountChoice(),
  withTransactionSaving<DeletesOtherSideError | UnknownPayeeError>(),
  withProps(({ _opened, _payeesParams }) => {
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
      _payees: listPayeesResource(_payeesParams, {
        request: (request) => ({
          ...atRenderedAddress(request),
          timeout: loadTimeoutMs,
        }),
      }),
    };
  }),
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
      /**
       * The Accounts that the opened transaction and, if it is a transfer, its other side can belong to: those with its
       * currency.
       */
      openedAccounts: computed((): AccountChoice[] => {
        const { account, otherAccount } = opened() ?? {};
        const choices = choicesInCurrencyOf(account, formAccounts());
        // Without the other side's own, the form couldn't show it, and saving would end the transfer.
        return account && otherAccount
          ? choicesInCurrencyOf(
              { ...otherAccount, currency: account.currency },
              choices,
            )
          : choices;
      }),
    };
  }),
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
     * Loads the Accounts and payees for the form for a new transaction, which must not show why an earlier one failed.
     * The form is `missing` if it is opened for an Account that isn't among them.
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
     * Loads a transaction and the Accounts and payees for its form, which must not show why an earlier one failed. It is
     * `missing` if it doesn't belong to the Account that the page's address names.
     */
    openTransaction: (accountId: string, id: string) => {
      patchState(store, {
        _opened: toOpened(id),
        _openedIn: accountId,
        _payeesParams: {},
      });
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
        store._refreshPayeesFor(changes, transactionEditErrorsOf),
      ),
    /**
     * Resolves to whether the transaction is gone, also if it already was. The versions are those of the opened
     * transaction. If it is a transfer, the other side is gone, too.
     */
    delete: (
      id: string,
      version: number,
      otherVersion: number | null,
    ): Promise<boolean> =>
      store._remove(
        store._api.deleteTransaction(
          id,
          { version, otherVersion: otherVersion ?? undefined },
          { timeout: saveTimeoutMs },
        ),
      ),
  })),
);
