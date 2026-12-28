import { computed, inject } from '@angular/core';
import {
  getPayeeResource,
  GetPayeeResponse,
  ListPayeesWithMentionsParams,
  listPayeesWithMentionsResource,
  PayeesService,
  PayeeWithMentions,
  RenamePayeeRequest,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  EditError,
  editErrorsOf,
  injectRenderedAddress,
  LANGUAGE,
  LoadStatus,
  loadTimeoutMs,
  Opened,
  saveTimeoutMs,
  statusOf,
  toOpened,
  withSaving,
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

/** The payee whose page is open. */
export type OpenedPayee = GetPayeeResponse;

/** The new name, saved unless the payee has changed since the `version` that was opened. */
export type PayeeChanges = RenamePayeeRequest;

/** The payees of the User's Workspace: the list, and the page for each one. */
export const PayeesStore = signalStore(
  withState({
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _listParams: undefined as ListPayeesWithMentionsParams | undefined,
    _openedParams: undefined as Opened | undefined,
  }),
  withProps(({ _listParams, _openedParams }) => {
    const atRenderedAddress = injectRenderedAddress();
    const options = {
      request: (request: Parameters<typeof atRenderedAddress>[0]) => ({
        ...atRenderedAddress(request),
        timeout: loadTimeoutMs,
      }),
    };
    return {
      _api: inject(PayeesService),
      _byName: new Intl.Collator(inject(LANGUAGE)).compare,
      _list: listPayeesWithMentionsResource(_listParams, options),
      _payee: getPayeeResource(
        computed(() => _openedParams()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _openedParams();
            return options.request(request);
          },
        },
      ),
    };
  }),
  withComputed(({ _list, _payee, _byName }) => ({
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
    openedStatus: computed(() => statusOf(_payee)),
    /** The payee whose page is open, and never an earlier state of it. */
    opened: computed((): OpenedPayee | undefined => currentValueOf(_payee)),
  })),
  withMethods((store) => {
    const load = () => patchState(store, { _listParams: {} });
    return {
      /** Loads the list for its page, without showing an earlier one. */
      load,
      /** For leaving the list's page: forgets the list, which may be another User's by the next visit. */
      unload: () => patchState(store, { _listParams: undefined }),
      /** For a list that was opened before a save was finished. */
      _loadIfShown: () => {
        if (store._listParams()) load();
      },
    };
  }),
  withSaving(),
  withComputed(({ errors }) => ({
    /** Why the last attempt to save failed. Without those of deleting, which Users can't do. */
    editErrors: computed(() => errors() as EditError[]),
  })),
  withMethods((store) => ({
    /** Loads a payee for its page, which must not show why an earlier attempt to save failed. */
    open: (id: string) => {
      patchState(store, { _openedParams: toOpened(id) });
      store._clearErrors();
    },
    /** Resolves to whether the payee was renamed. */
    rename: (id: string, changes: PayeeChanges): Promise<boolean> =>
      store._save(
        store._api.renamePayee(id, changes, { timeout: saveTimeoutMs }),
        editErrorsOf,
      ),
  })),
);
