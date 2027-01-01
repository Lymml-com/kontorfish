import { computed, inject } from '@angular/core';
import {
  getPayeeResource,
  GetPayeeResponse,
  ListPayeesWithMentionsParams,
  listPayeesWithMentionsResource,
  PayeesService,
  PayeeWithMentions,
  RenamePayeeRequest,
  UnknownPayeeInPeriod,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  defaultPeriod,
  EditError,
  editErrorsOf,
  injectPeriodDays,
  injectRenderedAddress,
  LANGUAGE,
  LoadStatus,
  loadTimeoutMs,
  Opened,
  Period,
  saveTimeoutMs,
  statusOf,
  TIME_ZONE,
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

/** A payee with its version, its totals in the period, and the numbers of everything that names it. */
export type Payee = PayeeWithMentions;

/** What the expenses and income without a payee come to in the period. */
export type UnknownPayee = UnknownPayeeInPeriod;

/** The payee whose page is open. */
export type OpenedPayee = GetPayeeResponse;

/** The new name, saved unless the payee has changed since the `version` that was opened. */
export type PayeeChanges = RenamePayeeRequest;

/** Which payee is meant, in the state that the User saw. */
type VersionOfPayee = Pick<Payee, 'id' | 'version'>;

/** A merge for the User to confirm, with both payees as the list has them. */
export interface PayeeMergeOffer {
  payee: Payee;
  kept: Payee;
}

/** The open list, with the period that the User has chosen on its page, which can change meanwhile. */
interface ShownList {
  period?: () => Period;
}

/** The payees of the User's Workspace: the list, and the page for each one. */
export const PayeesStore = signalStore(
  withState({
    // A new object is a new request. Unlike `reload()`, that drops the old value and an answer still to come.
    _shownList: undefined as ShownList | undefined,
    _openedParams: undefined as Opened | undefined,
    /** What the errors of the last attempt to save are about. */
    _attempt: 'rename' as 'rename' | 'merge',
    /** The payee to merge, as it was opened, and the one to keep, with its name if the API said that it has the new one. */
    _wanted: undefined as
      | { payee: VersionOfPayee; kept: { id: string; name?: string } }
      | undefined,
  }),
  withProps(({ _shownList, _openedParams }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    const days = injectPeriodDays(
      () => _shownList()?.period?.() ?? defaultPeriod,
    );
    const listParams = computed(
      (): ListPayeesWithMentionsParams | undefined => {
        const shown = _shownList();
        if (!shown) return undefined;
        // The time zone decides which day is today, so the totals are loaded again when it changes.
        return shown.period ? { timeZone: timeZone(), ...days() } : {};
      },
    );
    const options = {
      request: (request: Parameters<typeof atRenderedAddress>[0]) => ({
        ...atRenderedAddress(request),
        timeout: loadTimeoutMs,
      }),
    };
    return {
      _api: inject(PayeesService),
      _byName: new Intl.Collator(inject(LANGUAGE)).compare,
      /** The days that the chosen period covers. */
      days,
      _list: listPayeesWithMentionsResource(listParams, options),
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
    /** Apart from the payees, because nothing can be merged into it, or `null` if nothing lacks a payee. */
    unknownPayee: computed(
      (): UnknownPayee | null => currentValueOf(_list)?.unknownPayee ?? null,
    ),
    openedStatus: computed(() => statusOf(_payee)),
    /** The payee whose page is open, and never an earlier state of it. */
    opened: computed((): OpenedPayee | undefined => currentValueOf(_payee)),
  })),
  withMethods((store) => {
    const show = (_shownList: ShownList | undefined) =>
      patchState(store, { _shownList });
    return {
      /**
       * Loads the list for its page, without showing an earlier one. Without a period, nobody sees the totals, and they
       * cover all time.
       */
      load: (period?: () => Period) => show({ period }),
      /** For leaving the list's page: forgets the list, which may be another User's by the next visit. */
      unload: () => show(undefined),
      /** For a list that was opened before a save was finished. */
      _loadIfShown: () => {
        const shown = store._shownList();
        if (shown) show({ ...shown });
      },
    };
  }),
  withSaving(),
  withComputed(({ status, payees, _wanted }) => ({
    /** The wanted merge as the current list has it, once that is loaded, or why it can't be offered. */
    _offer: computed((): { merge?: PayeeMergeOffer; errors?: EditError[] } => {
      const wanted = _wanted();
      if (!wanted || status() !== 'loaded') return {};
      const find = (id: string) => payees().find((payee) => payee.id === id);
      const [payee, kept] = [find(wanted.payee.id), find(wanted.kept.id)];
      if (!payee || !kept) return { errors: [{ reason: 'missing' }] };
      return payee.version === wanted.payee.version &&
        kept.name === (wanted.kept.name ?? kept.name)
        ? { merge: { payee, kept } }
        : { errors: [{ reason: 'outdated' }] };
    }),
  })),
  withComputed(({ errors, _attempt, _offer }) => {
    const errorsOf = (attempt: 'rename' | 'merge') =>
      _attempt() === attempt ? errors() : [];
    return {
      /** The merge to confirm, because the User asked for it or another payee has the new name. */
      offeredMerge: computed(() => _offer().merge),
      /** Why the last attempt to save failed, if it was to rename the payee. */
      editErrors: computed(() => (_offer().errors ? [] : errorsOf('rename'))),
      /** The same if it was to merge it, or why a merge can't be offered. */
      mergeErrors: computed(() => _offer().errors ?? errorsOf('merge')),
    };
  }),
  withMethods((store) => ({
    /** Loads a payee for its page, which must not show why an earlier attempt to save failed. */
    open: (id: string) => {
      patchState(store, { _openedParams: toOpened(id), _wanted: undefined });
      store._clearErrors();
    },
    /**
     * Resolves to whether the payee was renamed. If another one has the name, `offeredMerge` follows once the open list is
     * loaded again.
     */
    rename: async (id: string, changes: PayeeChanges): Promise<boolean> => {
      patchState(store, { _attempt: 'rename', _wanted: undefined });
      const renamed = await store._save(
        store._api.renamePayee(id, changes, { timeout: saveTimeoutMs }),
        editErrorsOf,
      );
      const kept = takenBy(store.editErrors());
      if (kept) {
        store._loadIfShown();
        const payee = { id, version: changes.version };
        patchState(store, { _wanted: { payee, kept } });
      }
      return renamed;
    },
    /** Leads to `offeredMerge`, or to `mergeErrors` if the payee isn't in the list as it was opened. */
    askToMerge: ({ id, version }: VersionOfPayee, keptId: string) =>
      patchState(store, {
        _wanted: { payee: { id, version }, kept: { id: keptId } },
      }),
    /** For when the User doesn't want the offered merge. */
    declineMerge: () => patchState(store, { _wanted: undefined }),
    /**
     * Makes everything that names the payee name the kept one, and deletes the payee, unless either has changed since it was
     * loaded. Resolves to whether they were merged.
     */
    merge: (payee: VersionOfPayee, kept: VersionOfPayee): Promise<boolean> => {
      patchState(store, { _attempt: 'merge', _wanted: undefined });
      return store._save(
        store._api.mergePayees(
          payee.id,
          {
            keptPayeeId: kept.id,
            version: payee.version,
            keptVersion: kept.version,
          },
          { timeout: saveTimeoutMs },
        ),
        editErrorsOf,
      );
    },
  })),
);

/** The payee that already has the name. */
function takenBy(
  errors: readonly EditError[],
): Pick<Payee, 'id' | 'name'> | undefined {
  for (const error of errors) {
    if (error.reason !== 'invalidInput') continue;
    const { id, name } = error.params ?? {};
    if (
      error.code === 'name.takenByPayee' &&
      typeof id === 'string' &&
      typeof name === 'string'
    ) {
      return { id, name };
    }
  }
  return undefined;
}
