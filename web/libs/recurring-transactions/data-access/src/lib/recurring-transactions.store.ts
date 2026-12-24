import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import {
  CreateRecurringTransactionRequest,
  EditRecurringTransactionRequest,
  getRecurringTransactionResource,
  GetRecurringTransactionResponse,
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
  LoadStatus,
  loadTimeoutMs,
  Opened,
  readInputErrors,
  saveTimeoutMs,
  statusOf,
  toOpened,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { catchError, firstValueFrom, Observable, of, throwError } from 'rxjs';

export type RecurringTransaction = ListedRecurringTransaction;

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewRecurringTransaction = Omit<
  CreateRecurringTransactionRequest,
  'timeZone'
>;

/** One that can be edited, with its Account. */
export type OpenedRecurringTransaction = GetRecurringTransactionResponse;

/** Replaces everything that was saved. The amount is as in `NewRecurringTransaction`. */
export type RecurringTransactionChanges = EditRecurringTransactionRequest;

/**
 * The changes weren't saved, because the User first has to choose which transactions they apply to (`applyTo`): this many
 * exist already.
 */
export interface ApplyToNeeded {
  transactionCount: number;
}

/** An Account to choose in the form. */
export type AccountChoice = Pick<ListedAccount, 'id' | 'name' | 'currency'>;

/** Why a recurring transaction wasn't saved or deleted. */
export type RecurringTransactionsError =
  /** `maybeSaved`: no answer came. Trying again right away could set it up twice. */
  | { reason: 'notSaved' | 'maybeSaved' }
  /** What was to be edited has been deleted in the meantime. */
  | { reason: 'missing' }
  /** `maybeDeleted`: no answer came. */
  | { reason: 'notDeleted' | 'maybeDeleted' }
  | InputError;

/** The recurring transactions of the User's Workspace, and the forms to set one up and to edit or delete it. */
export const RecurringTransactionsStore = signalStore(
  withState({
    /** One is being saved; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as RecurringTransactionsError[],
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListRecurringTransactionsParams | undefined,
    _accountsParams: undefined as ListAccountsParams | undefined,
    _opened: undefined as Opened | undefined,
  }),
  withProps(({ _listParams, _accountsParams, _opened }) => {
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
      _recurringTransaction: getRecurringTransactionResource(
        computed(() => _opened()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _opened();
            return options.request(request);
          },
        },
      ),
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
  withComputed(({ _recurringTransaction, formStatus, formAccounts }) => {
    const openedStatus = computed((): LoadStatus => {
      const status = statusOf(_recurringTransaction);
      return status === 'loaded' ? formStatus() : status;
    });
    /** The recurring transaction whose form is open. */
    const opened = computed((): OpenedRecurringTransaction | undefined =>
      openedStatus() === 'loaded'
        ? currentValueOf(_recurringTransaction)
        : undefined,
    );
    return {
      openedStatus,
      opened,
      /** The Accounts that the opened one can belong to: those with its currency. */
      openedAccounts: computed((): AccountChoice[] => {
        const own = opened()?.account;
        if (!own) return [];
        const accounts = formAccounts().filter(
          ({ currency }) => currency === own.currency,
        );
        // Without its own, the form would show another one, and saving would move it there.
        return accounts.some(({ id }) => id === own.id)
          ? accounts
          : [own, ...accounts];
      }),
    };
  }),
  withMethods((store) => {
    const load = () => patchState(store, { _listParams: {} });
    /** For a list that was opened before the save was finished. */
    const loadIfShown = () => {
      if (store._listParams()) load();
    };
    /** Resolves to whether it was saved. `errorsOf` says why it was rejected, `unanswered` that no answer came. */
    const save = async (
      request: Observable<unknown>,
      errorsOf: (error: unknown) => RecurringTransactionsError[],
      unanswered: RecurringTransactionsError = { reason: 'maybeSaved' },
    ): Promise<boolean> => {
      const errors: RecurringTransactionsError[] = [];
      patchState(store, { saving: true, errors });
      try {
        await firstValueFrom(request);
        loadIfShown();
        return true;
      } catch (error) {
        const unknown = isOutcomeUnknown(error);
        if (unknown) loadIfShown();
        // Opening a form replaces the array, and that form must not show why an earlier one failed.
        if (store.errors() === errors) {
          patchState(store, {
            errors: unknown ? [unanswered] : errorsOf(error),
          });
        }
        return false;
      } finally {
        patchState(store, { saving: false });
      }
    };
    /** Loads the Accounts for the form, which must not show why an earlier one failed. */
    const openForm = () =>
      patchState(store, { _accountsParams: {}, errors: [] });
    return {
      /** Loads the list for its page, without showing an earlier one. */
      load,
      /** For leaving the list's page: forgets the list, which may be another User's by the next visit. */
      unload: () => patchState(store, { _listParams: undefined }),
      openForm,
      /** Resolves to whether the recurring transaction was saved. */
      create: (
        accountId: string,
        recurringTransaction: NewRecurringTransaction,
      ): Promise<boolean> =>
        save(
          store._inTimeZone((timeZone) =>
            store._api.createRecurringTransaction(
              accountId,
              { ...recurringTransaction, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
          saveErrorsOf,
        ),
      /** Loads a recurring transaction and the Accounts for its form. */
      openRecurringTransaction: (id: string) => {
        patchState(store, { _opened: toOpened(id) });
        openForm();
      },
      /** Resolves to whether the changes were saved, or to what has to be chosen first, which is no error. */
      edit: async (
        id: string,
        changes: RecurringTransactionChanges,
      ): Promise<boolean | ApplyToNeeded> => {
        let needed: ApplyToNeeded | undefined;
        const saved = await save(
          store._api.editRecurringTransaction(id, changes, {
            timeout: saveTimeoutMs,
          }),
          (error) => {
            needed = applyToNeededBy(error);
            return needed ? [] : editErrorsOf(error);
          },
        );
        return needed ?? saved;
      },
      /** Resolves to whether the recurring transaction is gone, also if it already was. */
      delete: (id: string): Promise<boolean> =>
        save(
          store._api
            .deleteRecurringTransaction(id, { timeout: saveTimeoutMs })
            .pipe(
              catchError((error) =>
                isNotFound(error) ? of(null) : throwError(() => error),
              ),
            ),
          () => [{ reason: 'notDeleted' }],
          { reason: 'maybeDeleted' },
        ),
    };
  }),
);

function saveErrorsOf(error: unknown): RecurringTransactionsError[] {
  return readInputErrors(error) ?? [{ reason: 'notSaved' }];
}

/** For saving what was opened before: it may have been deleted since. */
function editErrorsOf(error: unknown): RecurringTransactionsError[] {
  return isNotFound(error) ? [{ reason: 'missing' }] : saveErrorsOf(error);
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

function applyToNeededBy(error: unknown): ApplyToNeeded | undefined {
  const count = readInputErrors(error)?.find(
    ({ code }) => code === 'applyTo.missing',
  )?.params?.['count'];
  return typeof count === 'number' ? { transactionCount: count } : undefined;
}

/** For a whole list, which can't be missing: the API answers 404 only if the User has no Workspace of their own. */
function withoutMissing(status: ReturnType<typeof statusOf>) {
  return status === 'missing' ? 'failed' : status;
}
