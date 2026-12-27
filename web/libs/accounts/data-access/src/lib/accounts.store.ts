import { computed, inject } from '@angular/core';
import {
  AccountsService,
  CreateAccountRequest,
  EditAccountRequest,
  getAccountResource,
  GetAccountResponse,
  ListAccountsParams,
  ListedAccount,
  listAccountsResource,
} from '@kontorfish/accounts/api-client';
import {
  injectInTimeZone,
  injectRenderedAddress,
  InputError,
  isOutcomeUnknown,
  isOutdated,
  readInputErrors,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { firstValueFrom, Observable } from 'rxjs';

// A hung API must not hold up server-side rendering.
const loadTimeoutMs = 5_000;
// For requests a User is waiting for.
const saveTimeoutMs = 10_000;

export type AccountsStatus = 'loading' | 'failed' | 'loaded';

export type Account = ListedAccount;

export type NewAccount = Omit<CreateAccountRequest, 'startingBalance'> & {
  /** In the currency's minor unit, or `null` if none was entered. */
  startingBalance: number | null;
};

/** Why an Account wasn't saved. */
export type AccountsError =
  /** `maybeSaved`: no answer came. Trying again right away could create the Account twice. */
  | { reason: 'notSaved' | 'maybeSaved' }
  /** It has changed since it was opened. */
  | { reason: 'outdated' }
  | InputError;

export type OpenedAccountStatus = 'loading' | 'missing' | 'failed' | 'loaded';

export type OpenedAccount = GetAccountResponse;

/** Replaces the name and type, unless the Account has changed since the `version` that was opened. */
export type AccountChanges = EditAccountRequest;

function errorsOf(error: unknown): AccountsError[] {
  if (isOutdated(error)) return [{ reason: 'outdated' }];
  return readInputErrors(error) ?? [{ reason: 'notSaved' }];
}

export const AccountsStore = signalStore(
  withState({
    /** An Account is being saved; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as AccountsError[],
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListAccountsParams | undefined,
    _openedId: undefined as string | undefined,
    // Counts up, so that opening the same Account again is a new request too.
    _openings: 0,
  }),
  withProps(({ _listParams, _openedId, _openings }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    return {
      _api: inject(AccountsService),
      _inTimeZone: injectInTimeZone(),
      // The resource keeps server-side rendering waiting until the API has answered.
      _list: listAccountsResource(
        computed(() => {
          const params = _listParams();
          // It decides which day is today, so the list is loaded again when it changes.
          return params && { ...params, timeZone: timeZone() };
        }),
        {
          request: (request) => ({
            ...atRenderedAddress(request),
            timeout: loadTimeoutMs,
          }),
        },
      ),
      _opened: getAccountResource(_openedId, {
        request: (request) => {
          _openings();
          return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
        },
      }),
    };
  }),
  withComputed(({ _list, _opened }) => ({
    status: computed((): AccountsStatus => {
      if (_list.isLoading() || _list.status() === 'idle') return 'loading';
      return _list.hasValue() ? 'loaded' : 'failed';
    }),
    accounts: computed((): Account[] =>
      _list.hasValue() ? _list.value().accounts : [],
    ),
    openedStatus: computed((): OpenedAccountStatus => {
      if (_opened.isLoading()) return 'loading';
      if (_opened.hasValue()) return 'loaded';
      return _opened.statusCode() === 404 ? 'missing' : 'failed';
    }),
    /** The Account whose form is open, and never an earlier state of it. */
    opened: computed((): OpenedAccount | undefined =>
      !_opened.isLoading() && _opened.hasValue() ? _opened.value() : undefined,
    ),
  })),
  withMethods((store) => {
    const load = () => patchState(store, { _listParams: {} });
    /** For an overview that was opened before the save was finished. */
    const loadIfShown = () => {
      if (store._listParams()) load();
    };

    /** Resolves to whether the request succeeded. */
    const save = async (request: Observable<unknown>): Promise<boolean> => {
      const errors: AccountsError[] = [];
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
            errors: unknown ? [{ reason: 'maybeSaved' }] : errorsOf(error),
          });
        }
        return false;
      } finally {
        patchState(store, { saving: false });
      }
    };

    return {
      /** Loads the list for the overview, without showing an earlier one. */
      load,
      /** For leaving the overview: forgets the list, which may be another User's by the next visit. */
      unload: () => patchState(store, { _listParams: undefined }),
      /** For opening a form, which must not show why an earlier one failed. */
      clearErrors: () => patchState(store, { errors: [] }),
      /** Loads an Account for its form, even if it was open before. */
      open: (id: string) =>
        patchState(store, {
          // The ID comes from the page's address and must not lead to another endpoint.
          _openedId: encodeURIComponent(id),
          _openings: store._openings() + 1,
          errors: [],
        }),
      /** Resolves to whether the Account was created. */
      create: (account: NewAccount): Promise<boolean> => {
        const send = (request: CreateAccountRequest) =>
          store._api.createAccount(request, undefined, {
            timeout: saveTimeoutMs,
          });
        const { startingBalance, ...rest } = account;
        // Only a starting balance has a day, which the time zone decides.
        return save(
          startingBalance === null
            ? send({ ...rest, startingBalance: null })
            : store._inTimeZone((timeZone) =>
                send({
                  ...rest,
                  startingBalance: { amount: startingBalance, timeZone },
                }),
              ),
        );
      },
      /** Resolves to whether the changes were saved. */
      edit: (id: string, changes: AccountChanges): Promise<boolean> =>
        save(store._api.editAccount(id, changes, { timeout: saveTimeoutMs })),
    };
  }),
);
