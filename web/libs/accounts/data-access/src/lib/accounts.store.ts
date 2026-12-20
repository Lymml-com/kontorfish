import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import {
  AccountsService,
  CreateAccountRequest,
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
import { firstValueFrom } from 'rxjs';

// A hung API must not hold up server-side rendering.
const loadTimeoutMs = 5_000;
// For requests a User is waiting for.
const saveTimeoutMs = 10_000;

const notSaved =
  "Your Account couldn't be saved. Check your connection and try again.";

export type AccountsStatus = 'loading' | 'failed' | 'loaded';

export type Account = ListedAccount;

export type NewAccount = Omit<CreateAccountRequest, 'startingBalance'> & {
  /** In the currency's minor unit, or `null` if none was entered. */
  startingBalance: number | null;
};

export const AccountsStore = signalStore(
  withState({
    /** An Account is being saved; `errors` says why the last attempt failed. */
    saving: false,
    errors: [] as string[],
  }),
  withProps(() => ({
    _api: inject(AccountsService),
    // The resource keeps server-side rendering waiting until the API has answered.
    _list: listAccountsResource(undefined, {
      request: (request) => ({ ...request, timeout: loadTimeoutMs }),
    }),
  })),
  withComputed(({ _list }) => ({
    status: computed((): AccountsStatus => {
      // Also while reloading, because the old list lacks what was just saved.
      if (_list.isLoading()) return 'loading';
      return _list.hasValue() ? 'loaded' : 'failed';
    }),
    accounts: computed((): Account[] =>
      _list.hasValue() ? _list.value().accounts : [],
    ),
  })),
  withMethods((store) => ({
    load: () => {
      store._list.reload();
    },
    /** For opening a form, which must not show why an earlier one failed. */
    clearErrors: () => patchState(store, { errors: [] }),
    /** Resolves to whether the Account was created. */
    create: async (account: NewAccount): Promise<boolean> => {
      patchState(store, { saving: true, errors: [] });
      try {
        await firstValueFrom(
          store._api.createAccount(toRequest(account), undefined, {
            timeout: saveTimeoutMs,
          }),
        );
        store._list.reload();
        return true;
      } catch (error) {
        patchState(store, { errors: toErrors(error) });
        return false;
      } finally {
        patchState(store, { saving: false });
      }
    },
  })),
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

/** The API explains invalid input itself. */
function toErrors(error: unknown): string[] {
  const errors =
    error instanceof HttpErrorResponse && error.status === 400
      ? error.error?.errors
      : undefined;
  return errors ? Object.values<string[]>(errors).flat() : [notSaved];
}
