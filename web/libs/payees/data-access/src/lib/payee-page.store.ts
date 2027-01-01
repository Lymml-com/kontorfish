import { computed, inject, linkedSignal } from '@angular/core';
import {
  getPayeeOverviewResource,
  GetPayeeOverviewResponse,
  PayeesService,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  defaultPeriod,
  injectPeriodDays,
  injectRenderedAddress,
  loadTimeoutMs,
  Opened,
  Period,
  statusOf,
  TIME_ZONE,
  toOpened,
  transactionSections,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

/** A payee with its totals in the period, the recurring transactions that name it, and the first of its transactions. */
export type ShownPayee = GetPayeeOverviewResponse;

/** What a payee is called, whatever the period. */
type NamedPayee = Pick<ShownPayee, 'id' | 'name'>;

/** The payee to show, and the period that the User has chosen on its page, which can change meanwhile. */
interface ShownPage extends Opened {
  period: () => Period;
}

/** A payee's page: the payee with its totals, and its transactions in two sections that load in parts. */
export const PayeePageStore = signalStore(
  withState({ _shown: undefined as ShownPage | undefined }),
  withProps(({ _shown }) => {
    const atRenderedAddress = injectRenderedAddress();
    const timeZone = inject(TIME_ZONE);
    const days = injectPeriodDays(() => _shown()?.period() ?? defaultPeriod);
    return {
      /** The days that the chosen period covers. */
      days,
      _overview: getPayeeOverviewResource(
        computed(() => _shown()?.id),
        // It decides which day is today, so the page is loaded again when it changes.
        computed(() => ({
          timeZone: timeZone(),
          ...days(),
        })),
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
    payee: computed((): ShownPayee | undefined => currentValueOf(_overview)),
  })),
  withProps(({ _shown, payee, status }) => ({
    /** Only what it is called, also while another period of it is loaded or after that failed. */
    named: linkedSignal<
      { shown: ShownPage | undefined; payee: ShownPayee | undefined },
      NamedPayee | undefined
    >({
      source: () => ({ shown: _shown(), payee: payee() }),
      computation: ({ shown, payee }, before) => {
        if (payee) return { id: payee.id, name: payee.name };
        return before?.source.shown === shown && status() !== 'missing'
          ? before?.value
          : undefined;
      },
    }).asReadonly(),
  })),
  withProps(({ _shown, payee, days }) => {
    const api = inject(PayeesService);
    return transactionSections(payee, (after) =>
      api.listMorePayeeTransactions(
        _shown()?.id ?? '',
        { after, ...days() },
        { timeout: loadTimeoutMs },
      ),
    );
  }),
  withMethods((store) => ({
    /** Loads a payee's page, without showing an earlier one. */
    load: (id: string, period: () => Period) =>
      patchState(store, { _shown: { ...toOpened(id), period } }),
    /** After loading failed. */
    retry: () => store._overview.reload(),
    /** For leaving the page: forgets the payee, which may be another User's by the next visit. */
    unload: () => patchState(store, { _shown: undefined }),
  })),
);
