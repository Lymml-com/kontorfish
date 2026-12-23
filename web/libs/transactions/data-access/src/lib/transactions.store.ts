import { HttpErrorResponse, HttpResourceRef } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import {
  ChosenPreferences,
  DeviceTimeZone,
  injectRenderedAddress,
  InputError,
  isOutcomeUnknown,
  readInputErrors,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import {
  CreateTransactionRequest,
  EditTransactionRequest,
  AddStartingBalanceRequest,
  getAccountResource,
  GetAccountResponse,
  getStartingBalanceResource,
  GetStartingBalanceResponse,
  getTransactionResource,
  GetTransactionResponse,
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
import {
  catchError,
  defer,
  firstValueFrom,
  from,
  Observable,
  of,
  switchMap,
  throwError,
} from 'rxjs';

// A hung API must not hold up server-side rendering.
const loadTimeoutMs = 5_000;
// For requests a User is waiting for.
const saveTimeoutMs = 10_000;

/** `missing`: the Account or transaction doesn't exist, or the User can't reach it. */
export type AccountStatus = 'loading' | 'missing' | 'failed' | 'loaded';

export type Transaction = ListedTransaction;

/** The amount is negative for an expense, and `null` if there is none that can be read. */
export type NewTransaction = Omit<CreateTransactionRequest, 'timeZone'>;

/** An expense or income that can be edited, with its Account. */
export type OpenedTransaction = GetTransactionResponse;

/** Replaces everything that was saved. The amount is as in `NewTransaction`. */
export type TransactionChanges = Omit<EditTransactionRequest, 'timeZone'>;

/** The opening transaction of an Account, with the Account, to correct. */
export type OpenedStartingBalance = GetStartingBalanceResponse;

/** What a User enters for a starting balance. The amount is `null` if there is none that can be read. */
export type StartingBalanceInput = Omit<AddStartingBalanceRequest, 'timeZone'>;

/** Why a transaction wasn't saved or deleted. */
export type TransactionsError =
  /** `maybeSaved`: no answer came. Trying again right away could record the transaction twice. */
  | { reason: 'notSaved' | 'maybeSaved' }
  | { reason: 'notDeleted' | 'maybeDeleted' }
  /** The transaction to edit has been deleted in the meantime. */
  | { reason: 'missing' }
  | InputError;

/** An Account or a transaction to load. A new object is a new request, which drops the old answer and one still to come. */
interface Opened {
  id: string;
}

export const TransactionsStore = signalStore(
  withState({
    /** A transaction is being saved or deleted; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as TransactionsError[],
    _listed: undefined as Opened | undefined,
    _form: undefined as Opened | undefined,
    _opened: undefined as Opened | undefined,
    _startingBalanceOf: undefined as Opened | undefined,
  }),
  withProps(({ _listed, _form, _opened, _startingBalanceOf }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    /** For the `request` option of the resource that loads this Account or transaction. */
    const requestOf =
      (opened: () => Opened | undefined) =>
      (request: Parameters<typeof atRenderedAddress>[0]) => {
        // Read here, because the ID alone stays the same when it is loaded again.
        opened();
        return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
      };
    return {
      _api: inject(TransactionsService),
      _preferences: inject(ChosenPreferences),
      _timeZone: timeZone,
      _deviceTimeZone: inject(DeviceTimeZone),
      // The resources keep server-side rendering waiting until the API has answered.
      _list: listTransactionsResource(
        computed(() => _listed()?.id),
        // It decides which day is today, so the list is loaded again when it changes.
        computed(() => ({ timeZone: timeZone() })),
        { request: requestOf(_listed) },
      ),
      _formAccount: getAccountResource(
        computed(() => _form()?.id),
        { request: requestOf(_form) },
      ),
      _transaction: getTransactionResource(
        computed(() => _opened()?.id),
        { request: requestOf(_opened) },
      ),
      _startingBalance: getStartingBalanceResource(
        computed(() => _startingBalanceOf()?.id),
        { request: requestOf(_startingBalanceOf) },
      ),
    };
  }),
  withComputed(({ _list, _formAccount, _transaction, _startingBalance }) => ({
    /** Of the Account's page. */
    status: computed(() => statusOf(_list)),
    /** The Account whose page is open, with its balances. */
    account: computed(
      (): TransactionsAccount | undefined => currentValueOf(_list)?.account,
    ),
    /** Those after today, the nearest first. */
    upcoming: computed(
      (): Transaction[] => currentValueOf(_list)?.upcoming ?? [],
    ),
    /** Those up to today, the newest first. */
    transactions: computed(
      (): Transaction[] => currentValueOf(_list)?.transactions ?? [],
    ),
    formStatus: computed(() => statusOf(_formAccount)),
    /** The Account whose form is open. */
    formAccount: computed((): GetAccountResponse | undefined =>
      currentValueOf(_formAccount),
    ),
    openedStatus: computed(() => statusOf(_transaction)),
    /** The transaction whose form is open. */
    opened: computed((): OpenedTransaction | undefined =>
      currentValueOf(_transaction),
    ),
    /** `missing` also if the Account has no starting balance. */
    startingBalanceStatus: computed(() => statusOf(_startingBalance)),
    /** The starting balance whose form is open. */
    startingBalance: computed((): OpenedStartingBalance | undefined =>
      currentValueOf(_startingBalance),
    ),
  })),
  withMethods((store) => {
    /** For a page that was opened before the save was finished. */
    const loadIfShown = () => {
      const listed = store._listed();
      if (listed) patchState(store, { _listed: { ...listed } });
    };

    /** Resolves to whether the request succeeded. `errorsOf` says why it was rejected. */
    const send = async (
      request: Observable<unknown>,
      unanswered: TransactionsError,
      errorsOf: (error: unknown) => TransactionsError[],
    ): Promise<boolean> => {
      const errors: TransactionsError[] = [];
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

    const save = (
      request: Observable<unknown>,
      errorsOf = saveErrorsOf,
    ): Promise<boolean> => send(request, { reason: 'maybeSaved' }, errorsOf);

    /** Otherwise the device's time zone would decide which day is today, although the User may have chosen another. */
    const withTimeZone = (
      request: (timeZone: string) => Observable<unknown>,
    ): Observable<unknown> => {
      const sent = defer(() => {
        store._deviceTimeZone.update();
        return request(store._timeZone());
      });
      return store._preferences.unknown
        ? from(store._preferences.loadIfUnknown()).pipe(switchMap(() => sent))
        : sent;
    };

    const editErrorsOf = (error: unknown): TransactionsError[] =>
      isNotFound(error) ? [{ reason: 'missing' }] : saveErrorsOf(error);

    /** Resolves to whether it is gone, also if it already was. */
    const remove = (request: Observable<unknown>): Promise<boolean> =>
      send(
        request.pipe(
          catchError((error) =>
            isNotFound(error) ? of(null) : throwError(() => error),
          ),
        ),
        { reason: 'maybeDeleted' },
        () => [{ reason: 'notDeleted' }],
      );

    return {
      /** Loads an Account's page, without showing an earlier one. */
      load: (accountId: string) =>
        patchState(store, { _listed: toOpened(accountId) }),
      /** For leaving the Account's page: forgets it, because it may be another User's by the next visit. */
      unload: () => patchState(store, { _listed: undefined }),
      /** Loads the Account for a form, which must not show why an earlier one failed. */
      openForm: (accountId: string) =>
        patchState(store, { _form: toOpened(accountId), errors: [] }),
      /** Resolves to whether the transaction was saved. */
      record: (
        accountId: string,
        transaction: NewTransaction,
      ): Promise<boolean> =>
        save(
          withTimeZone((timeZone) =>
            store._api.createTransaction(
              accountId,
              { ...transaction, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
        ),
      /** Loads a transaction for its form, which must not show why an earlier one failed. */
      openTransaction: (id: string) =>
        patchState(store, { _opened: toOpened(id), errors: [] }),
      /** Resolves to whether the changes were saved. */
      edit: (id: string, changes: TransactionChanges): Promise<boolean> =>
        save(
          withTimeZone((timeZone) =>
            store._api.editTransaction(
              id,
              { ...changes, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
          editErrorsOf,
        ),
      /** Resolves to whether the transaction is gone, also if it already was. */
      delete: (id: string): Promise<boolean> =>
        remove(store._api.deleteTransaction(id, { timeout: saveTimeoutMs })),
      /** Loads an Account's starting balance for its form, which must not show why an earlier one failed. */
      openStartingBalance: (accountId: string) =>
        patchState(store, {
          _startingBalanceOf: toOpened(accountId),
          errors: [],
        }),
      /** Resolves to whether it was saved. An Account has at most one. */
      addStartingBalance: (
        accountId: string,
        startingBalance: StartingBalanceInput,
      ): Promise<boolean> =>
        save(
          withTimeZone((timeZone) =>
            store._api.addStartingBalance(
              accountId,
              { ...startingBalance, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
        ),
      /** Resolves to whether the correction was saved. */
      editStartingBalance: (
        accountId: string,
        startingBalance: StartingBalanceInput,
      ): Promise<boolean> =>
        save(
          withTimeZone((timeZone) =>
            store._api.editStartingBalance(
              accountId,
              { ...startingBalance, timeZone },
              { timeout: saveTimeoutMs },
            ),
          ),
          editErrorsOf,
        ),
      /** Resolves to whether the Account has none any more, also if it had none. */
      deleteStartingBalance: (accountId: string): Promise<boolean> =>
        remove(
          store._api.deleteStartingBalance(accountId, {
            timeout: saveTimeoutMs,
          }),
        ),
    };
  }),
);

/** It comes from the page's address and must not lead to another endpoint. */
function toOpened(id: string): Opened {
  return { id: encodeURIComponent(id) };
}

function saveErrorsOf(error: unknown): TransactionsError[] {
  return readInputErrors(error) ?? [{ reason: 'notSaved' }];
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

function statusOf(resource: HttpResourceRef<unknown>): AccountStatus {
  if (resource.isLoading() || resource.status() === 'idle') return 'loading';
  if (resource.hasValue()) return 'loaded';
  return resource.statusCode() === 404 ? 'missing' : 'failed';
}

/** Never an earlier state, which a resource keeps while it loads the same address again. */
function currentValueOf<T>(
  resource: HttpResourceRef<T | undefined>,
): T | undefined {
  return !resource.isLoading() && resource.hasValue()
    ? resource.value()
    : undefined;
}
