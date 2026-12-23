import { computed } from '@angular/core';
import { injectRenderedAddress } from '@kontorfish/shared/data-access';
import {
  ListAccountsParams,
  listAccountsResource,
  ListedAccount,
} from '@kontorfish/transactions/api-client';
import {
  patchState,
  signalStoreFeature,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import {
  AccountStatus,
  currentValueOf,
  loadTimeoutMs,
  statusOf,
} from './resources';

/** An Account to choose in a form. */
export type AccountChoice = Pick<ListedAccount, 'id' | 'name' | 'currency'>;

/** The Accounts that a form offers, and the one it was opened for, as in the page's address. */
export function withAccountChoice() {
  return signalStoreFeature(
    withState({
      _formAccountId: undefined as string | undefined,
      // A new object is a new request.
      _accountsParams: undefined as ListAccountsParams | undefined,
    }),
    withProps(({ _accountsParams }) => {
      const atRenderedAddress = injectRenderedAddress();
      return {
        _accounts: listAccountsResource(_accountsParams, {
          request: (request) => ({
            ...atRenderedAddress(request),
            timeout: loadTimeoutMs,
          }),
        }),
      };
    }),
    withComputed(({ _accounts, _formAccountId }) => {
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
      return {
        _accountsStatus: accountsStatus,
        /** `missing` if the form was opened for an Account that isn't among them. */
        formStatus: computed((): AccountStatus => {
          const status = accountsStatus();
          const isMissing =
            _formAccountId() !== undefined && formAccount() === undefined;
          return status === 'loaded' && isMissing ? 'missing' : status;
        }),
        /** Every Account that can be chosen. */
        formAccounts,
        /** The Account that the form was opened for. */
        formAccount,
      };
    }),
    withMethods((store) => ({
      /** Loads the Accounts anew, without those loaded before. */
      _loadAccounts: (accountId?: string) =>
        patchState(store, { _formAccountId: accountId, _accountsParams: {} }),
    })),
  );
}
