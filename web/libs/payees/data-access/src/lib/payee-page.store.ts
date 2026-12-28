import { computed, inject } from '@angular/core';
import {
  getPayeeOverviewResource,
  GetPayeeOverviewResponse,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  injectRenderedAddress,
  loadTimeoutMs,
  Opened,
  statusOf,
  TIME_ZONE,
  toOpened,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

/** A payee with what went to it and came from it up to today, for each currency, and the recurring transactions that name it. */
export type PayeeOverview = GetPayeeOverviewResponse;

/** A payee's page. */
export const PayeePageStore = signalStore(
  withState({ _shown: undefined as Opened | undefined }),
  withProps(({ _shown }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    return {
      _overview: getPayeeOverviewResource(
        computed(() => _shown()?.id),
        // It decides which day is today, so the page is loaded again when it changes.
        computed(() => ({ timeZone: timeZone() })),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _shown();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withComputed(({ _overview }) => ({
    status: computed(() => statusOf(_overview)),
    /** The payee whose page is open, and never an earlier state of it. */
    payee: computed((): PayeeOverview | undefined => currentValueOf(_overview)),
  })),
  withMethods((store) => ({
    /** Loads a payee's page, without showing an earlier one. */
    load: (id: string) => patchState(store, { _shown: toOpened(id) }),
    /** For leaving the page: forgets the payee, which may be another User's by the next visit. */
    unload: () => patchState(store, { _shown: undefined }),
  })),
);
