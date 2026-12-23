import { computed, inject } from '@angular/core';
import {
  injectRenderedAddress,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import {
  ListedTransaction,
  listTransactionsResource,
  ListTransactionsResponse,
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
import { firstValueFrom } from 'rxjs';
import {
  currentValueOf,
  loadTimeoutMs,
  Opened,
  statusOf,
  toOpened,
} from './resources';

export type Transaction = ListedTransaction;

/** A section of the Account's page, which loads more in parts of its own. */
export type TransactionsSection = 'upcoming' | 'transactions';

/** Whether a section has more to load: `none` once everything is shown. */
export type MoreStatus = 'none' | 'available' | 'loading' | 'failed';

/** What a section has loaded beyond its first part. */
interface MoreParts {
  transactions: Transaction[];
  /** Where the next part starts, as the last part returned it, or `null` if there is none. */
  after: string | null;
  status: 'idle' | 'loading' | 'failed';
}

/** The parts added to one answer of the list, which loading the list again forgets. */
interface AddedParts {
  to: ListTransactionsResponse;
  upcoming?: MoreParts;
  transactions?: MoreParts;
}

/** An Account's page: the Account with its balances, and its transactions in two sections that load in parts. */
export const AccountPageStore = signalStore(
  withState({
    _listed: undefined as Opened | undefined,
    _added: undefined as AddedParts | undefined,
  }),
  withProps(({ _listed }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    return {
      _api: inject(TransactionsService),
      // The resource keeps server-side rendering waiting until the API has answered.
      _list: listTransactionsResource(
        computed(() => _listed()?.id),
        // It decides which day is today, so the list is loaded again when it changes.
        computed(() => ({ timeZone: timeZone() })),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _listed();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withComputed(({ _list, _added }) => {
    const transactionsOf = (section: TransactionsSection) =>
      computed((): Transaction[] => {
        const list = currentValueOf(_list);
        if (!list) return [];
        return [
          ...list[section],
          ...(partsOf(_added(), list, section)?.transactions ?? []),
        ];
      });
    const moreStatusOf = (section: TransactionsSection) =>
      computed((): MoreStatus => {
        const list = currentValueOf(_list);
        if (!list) return 'none';
        const added = partsOf(_added(), list, section);
        if (added?.status === 'loading' || added?.status === 'failed') {
          return added.status;
        }
        const after = added ? added.after : list[moreOf[section]];
        return after === null ? 'none' : 'available';
      });
    return {
      _shownList: computed(() => currentValueOf(_list)),
      status: computed(() => statusOf(_list)),
      /** The Account whose page is open, with its balances. */
      account: computed(
        (): TransactionsAccount | undefined => currentValueOf(_list)?.account,
      ),
      /** Those after today, the nearest first, as far as they are loaded. */
      upcoming: transactionsOf('upcoming'),
      moreUpcoming: moreStatusOf('upcoming'),
      /** Those up to today, the newest first, as far as they are loaded. */
      transactions: transactionsOf('transactions'),
      moreTransactions: moreStatusOf('transactions'),
    };
  }),
  withMethods((store) => {
    /** Adds to the parts of the list they were loaded for, and to nothing once it has been loaded again. */
    const updateParts = (
      list: ListTransactionsResponse,
      section: TransactionsSection,
      update: (parts: MoreParts) => MoreParts,
    ) => {
      if (store._shownList() !== list) return;
      const added = store._added();
      const current = added?.to === list ? added : { to: list };
      const parts = current[section] ?? {
        transactions: [],
        after: list[moreOf[section]],
        status: 'idle',
      };
      patchState(store, { _added: { ...current, [section]: update(parts) } });
    };

    return {
      /** Loads an Account's page, without showing an earlier one. */
      load: (accountId: string) =>
        patchState(store, { _listed: toOpened(accountId) }),
      /** For leaving the Account's page: forgets it, because it may be another User's by the next visit. */
      unload: () =>
        patchState(store, { _listed: undefined, _added: undefined }),
      /** After saving: for a page that was opened before the save was finished. */
      loadIfShown: () => {
        const listed = store._listed();
        if (listed) patchState(store, { _listed: { ...listed } });
      },
      /** Loads the next part of a section, if it has more. Failing leaves what is shown. */
      loadMore: async (section: TransactionsSection): Promise<void> => {
        const list = store._shownList();
        const listed = store._listed();
        if (!list || !listed) return;
        const { after, status } = partsOf(store._added(), list, section) ?? {
          after: list[moreOf[section]],
          status: 'idle',
        };
        if (after === null || status === 'loading') return;
        updateParts(list, section, (parts) => ({
          ...parts,
          status: 'loading',
        }));
        try {
          const part = await firstValueFrom(
            store._api.listMoreTransactions(
              listed.id,
              { after },
              { timeout: loadTimeoutMs },
            ),
          );
          updateParts(list, section, (parts) => {
            // A transaction moved further down since the first part was loaded is shown already.
            const shown = new Set(
              [...list[section], ...parts.transactions].map(({ id }) => id),
            );
            return {
              transactions: [
                ...parts.transactions,
                ...part.transactions.filter(({ id }) => !shown.has(id)),
              ],
              after: part.more,
              status: 'idle',
            };
          });
        } catch {
          updateParts(list, section, (parts) => ({
            ...parts,
            status: 'failed',
          }));
        }
      },
    };
  }),
);

/** Where each section's first part says that the next one starts. */
const moreOf = {
  upcoming: 'moreUpcoming',
  transactions: 'moreTransactions',
} as const satisfies Record<
  TransactionsSection,
  keyof ListTransactionsResponse
>;

/** The parts a section has added to this answer of the list. */
function partsOf(
  added: AddedParts | undefined,
  list: ListTransactionsResponse,
  section: TransactionsSection,
): MoreParts | undefined {
  return added?.to === list ? added[section] : undefined;
}
