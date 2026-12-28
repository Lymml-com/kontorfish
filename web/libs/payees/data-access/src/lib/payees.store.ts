import { computed, inject } from '@angular/core';
import {
  ListPayeesWithMentionsParams,
  listPayeesWithMentionsResource,
  PayeeWithMentions,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  injectRenderedAddress,
  LANGUAGE,
  LoadStatus,
  loadTimeoutMs,
  statusOf,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

/** A payee with the numbers of transactions and recurring transactions that name it. */
export type Payee = PayeeWithMentions;

/** The payees of the User's Workspace. */
export const PayeesStore = signalStore(
  withState({
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListPayeesWithMentionsParams | undefined,
  }),
  withProps(({ _listParams }) => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _byName: new Intl.Collator(inject(LANGUAGE)).compare,
      _list: listPayeesWithMentionsResource(_listParams, {
        request: (request) => ({
          ...atRenderedAddress(request),
          timeout: loadTimeoutMs,
        }),
      }),
    };
  }),
  withComputed(({ _list, _byName }) => ({
    status: computed((): Exclude<LoadStatus, 'missing'> => {
      const status = statusOf(_list);
      // A list can't be missing: the API answers 404 only if the User has no Workspace of their own.
      return status === 'missing' ? 'failed' : status;
    }),
    /** Sorted by name in the User's language. */
    payees: computed((): Payee[] =>
      [...(currentValueOf(_list)?.payees ?? [])].sort((a, b) =>
        _byName(a.name, b.name),
      ),
    ),
  })),
  withMethods((store) => ({
    /** Loads the list for its page, without showing an earlier one. */
    load: () => patchState(store, { _listParams: {} }),
    /** For leaving the list's page: forgets the list, which may be another User's by the next visit. */
    unload: () => patchState(store, { _listParams: undefined }),
  })),
);
