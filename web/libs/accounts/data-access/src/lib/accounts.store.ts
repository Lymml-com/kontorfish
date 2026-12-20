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

const notSaved =
  "Your Account couldn't be saved. Check your connection and try again.";
// Trying again right away could create the Account twice.
const maybeSaved =
  'Kontorfish got no answer, so your Account may have been saved or not. Check the overview before you try again.';

export type AccountsStatus = 'loading' | 'failed' | 'loaded';

export type Account = ListedAccount;

export type NewAccount = Omit<CreateAccountRequest, 'startingBalance'> & {
  /** In the currency's minor unit, or `null` if none was entered. */
  startingBalance: number | null;
};

export type OpenedAccountStatus = 'loading' | 'missing' | 'failed' | 'loaded';

export type OpenedAccount = GetAccountResponse;

export type AccountChanges = EditAccountRequest;

export const AccountsStore = signalStore(
  withState({
    /** An Account is being saved; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as string[],
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListAccountsParams | undefined,
    _openedId: undefined as string | undefined,
    // Counts up, so that opening the same Account again is a new request too.
    _openings: 0,
  }),
  withProps(({ _listParams, _openedId, _openings }) => ({
    _api: inject(AccountsService),
    // The resource keeps server-side rendering waiting until the API has answered.
    _list: listAccountsResource(_listParams, {
      request: (request) => ({ ...request, timeout: loadTimeoutMs }),
    }),
    _opened: getAccountResource(_openedId, {
      request: (request) => {
        _openings();
        return { ...request, timeout: loadTimeoutMs };
      },
    }),
  })),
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
      const errors: string[] = [];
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
            errors: unknown ? [maybeSaved] : toErrors(error),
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
      create: (account: NewAccount): Promise<boolean> =>
        save(
          store._api.createAccount(toRequest(account), undefined, {
            timeout: saveTimeoutMs,
          }),
        ),
      /** Resolves to whether the changes were saved. */
      edit: (id: string, changes: AccountChanges): Promise<boolean> =>
        save(store._api.editAccount(id, changes, { timeout: saveTimeoutMs })),
    };
  }),
);

function toRequest({
  startingBalance,
  ...account
}: NewAccount): CreateAccountRequest {
  return {
    ...account,
    startingBalance:
      startingBalance === null
        ? null
        : { amount: startingBalance, date: today() },
  };
}

/** The date in the User's time zone; `toISOString` would give the one in UTC. */
function today(): string {
  const now = new Date();
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whether the request may have succeeded: it timed out, or its answer got lost on the way or in a proxy. */
function isOutcomeUnknown(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status < 400 || error.status === 502 || error.status === 504)
  );
}

/** The API explains invalid input itself. */
function toErrors(error: unknown): string[] {
  const errors =
    error instanceof HttpErrorResponse && error.status === 400
      ? error.error?.errors
      : undefined;
  return errors ? Object.values<string[]>(errors).flat() : [notSaved];
}
