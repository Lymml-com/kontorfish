import { HttpErrorResponse } from '@angular/common/http';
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
  ChosenPreferences,
  DeviceTimeZone,
  injectRenderedAddress,
  InputError,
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
import { defer, firstValueFrom, from, Observable, switchMap } from 'rxjs';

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
  { reason: 'notSaved' | 'maybeSaved' } | InputError;

export type OpenedAccountStatus = 'loading' | 'missing' | 'failed' | 'loaded';

export type OpenedAccount = GetAccountResponse;

export type AccountChanges = EditAccountRequest;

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
    return {
      _api: inject(AccountsService),
      _preferences: inject(ChosenPreferences),
      _timeZone: inject(TIME_ZONE),
      _deviceTimeZone: inject(DeviceTimeZone),
      // The resource keeps server-side rendering waiting until the API has answered.
      _list: listAccountsResource(_listParams, {
        request: (request) => ({
          ...atRenderedAddress(request),
          timeout: loadTimeoutMs,
        }),
      }),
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
            errors: unknown
              ? [{ reason: 'maybeSaved' }]
              : (readInputErrors(error) ?? [{ reason: 'notSaved' }]),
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
        const request = defer(() => {
          store._deviceTimeZone.update();
          return store._api.createAccount(
            toRequest(account, store._timeZone()),
            undefined,
            { timeout: saveTimeoutMs },
          );
        });
        // Otherwise the device's time zone would decide the day, although the User may have chosen another one.
        const needsPreferences =
          account.startingBalance !== null && store._preferences.unknown;
        return save(
          needsPreferences
            ? from(store._preferences.loadIfUnknown()).pipe(
                switchMap(() => request),
              )
            : request,
        );
      },
      /** Resolves to whether the changes were saved. */
      edit: (id: string, changes: AccountChanges): Promise<boolean> =>
        save(store._api.editAccount(id, changes, { timeout: saveTimeoutMs })),
    };
  }),
);

/** The API works out from the time zone which day it is. */
function toRequest(
  { startingBalance, ...account }: NewAccount,
  timeZone: string,
): CreateAccountRequest {
  return {
    ...account,
    startingBalance:
      startingBalance === null ? null : { amount: startingBalance, timeZone },
  };
}

/** Whether the request may have succeeded: it timed out, or its answer got lost on the way or in a proxy. */
function isOutcomeUnknown(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status < 400 || error.status === 502 || error.status === 504)
  );
}
