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
  getStartingBalanceResource,
  GetStartingBalanceResponse,
  getTransactionResource,
  GetTransactionResponse,
  ListAccountsParams,
  listAccountsResource,
  ListedAccount,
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

/** An Account to choose in a form. */
export type AccountChoice = Pick<ListedAccount, 'id' | 'name' | 'currency'>;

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
  /**
   * Saving would put a transaction before the starting balance, which may already include it. Sending it again with
   * `acceptBeforeStart` saves it anyway. `start` is the day the Account starts, such as `2026-12-01`.
   */
  | { reason: 'beforeStart'; start: string }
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
    /** The Account that the form for a new transaction was opened for, if any, as in the page's address. */
    _formAccountId: undefined as string | undefined,
    // Like `Opened`, a new object is a new request.
    _accountsParams: undefined as ListAccountsParams | undefined,
    _opened: undefined as Opened | undefined,
    _startingBalanceOf: undefined as Opened | undefined,
  }),
  withProps(({ _listed, _accountsParams, _opened, _startingBalanceOf }) => {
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
      /** To choose from in a form. */
      _accounts: listAccountsResource(_accountsParams, {
        request: (request) => ({
          ...atRenderedAddress(request),
          timeout: loadTimeoutMs,
        }),
      }),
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
  withComputed(
    ({ _list, _accounts, _formAccountId, _transaction, _startingBalance }) => {
      const formAccounts = computed(
        (): AccountChoice[] => currentValueOf(_accounts)?.accounts ?? [],
      );
      const formAccount = computed(() =>
        formAccounts().find(({ id }) => id === _formAccountId()),
      );
      const accountsStatus = computed(() => {
        const status = statusOf(_accounts);
        // It's about the whole list, not about the Account that the page's address names.
        return status === 'missing' ? 'failed' : status;
      });
      const openedStatus = computed((): AccountStatus => {
        const status = statusOf(_transaction);
        return status === 'loaded' ? accountsStatus() : status;
      });
      /** The transaction whose form is open. */
      const opened = computed((): OpenedTransaction | undefined =>
        openedStatus() === 'loaded' ? currentValueOf(_transaction) : undefined,
      );
      return {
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
        /** Of the form for a new transaction. */
        formStatus: computed((): AccountStatus => {
          const status = accountsStatus();
          const isMissing =
            _formAccountId() !== undefined && formAccount() === undefined;
          return status === 'loaded' && isMissing ? 'missing' : status;
        }),
        /** Every Account that a new transaction can belong to. */
        formAccounts,
        /** The Account that the form was opened for. */
        formAccount,
        openedStatus,
        opened,
        /** The Accounts that the opened transaction can belong to: those with its currency. */
        openedAccounts: computed((): AccountChoice[] => {
          const own = opened()?.account;
          if (!own) return [];
          const accounts = formAccounts().filter(
            ({ currency }) => currency === own.currency,
          );
          // Without its own, the form would show another one, and saving would move the transaction there.
          return accounts.some(({ id }) => id === own.id)
            ? accounts
            : [own, ...accounts];
        }),
        /** `missing` also if the Account has no starting balance. */
        startingBalanceStatus: computed(() => statusOf(_startingBalance)),
        /** The starting balance whose form is open. */
        startingBalance: computed((): OpenedStartingBalance | undefined =>
          currentValueOf(_startingBalance),
        ),
      };
    },
  ),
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
      /**
       * Loads the Accounts for the form for a new transaction, which must not show why an earlier one failed. The form
       * is `missing` if it is opened for an Account that isn't among them.
       */
      openForm: (accountId?: string) =>
        patchState(store, {
          _formAccountId: accountId,
          _accountsParams: {},
          errors: [],
        }),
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
      /** Loads a transaction and the Accounts for its form, which must not show why an earlier one failed. */
      openTransaction: (id: string) =>
        patchState(store, {
          _opened: toOpened(id),
          _accountsParams: {},
          errors: [],
        }),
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
  const errors = readInputErrors(error);
  if (!errors) return [{ reason: 'notSaved' }];
  // The API sends it only once the input is valid, so it comes alone.
  const warning = errors.find(({ code }) => code === 'date.beforeStart');
  return warning
    ? [{ reason: 'beforeStart', start: String(warning.params?.['start']) }]
    : errors;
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
