import { computed, inject, linkedSignal } from '@angular/core';
import {
  getPayeeOverviewResource,
  GetPayeeOverviewResponse,
  getUnknownPayeeOverviewResource,
  GetUnknownPayeeOverviewResponse,
  PayeesService,
} from '@kontorfish/payees/api-client';
import {
  currentValueOf,
  defaultPeriod,
  injectPeriodDays,
  injectLoadOptions,
  LoadStatus,
  loadTimeoutMs,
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

/** The unknown payee (ADR 0022) has neither an ID nor a name. The page calls it something in the User's language. */
const unknownPayee = { id: null, name: null };

/** A payee with its totals in the period, the recurring transactions that name it, and the first of its transactions. */
export type ShownPayee =
  | GetPayeeOverviewResponse
  | (GetUnknownPayeeOverviewResponse & typeof unknownPayee);

/** What a payee is called, whatever the period. */
type NamedPayee = Pick<ShownPayee, 'id' | 'name'>;

/** The payee to show, and the period that the User has chosen on its page, which can change meanwhile. */
interface ShownPage {
  /** `null` for the unknown payee. */
  id: string | null;
  period: () => Period;
}

/** A payee's page: the payee with its totals, and its transactions in two sections that load in parts. */
export const PayeePageStore = signalStore(
  withState({ _shown: undefined as ShownPage | undefined }),
  withProps(({ _shown }) => {
    const options = injectLoadOptions();
    const timeZone = inject(TIME_ZONE);
    const days = injectPeriodDays(() => _shown()?.period() ?? defaultPeriod);
    // The time zone decides which day is today, so the page is loaded again when it changes.
    const params = computed(() => ({ timeZone: timeZone(), ...days() }));
    return {
      /** The days that the chosen period covers. */
      days,
      _overview: getPayeeOverviewResource(
        computed(() => _shown()?.id ?? undefined),
        params,
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _shown();
            return options.request(request);
          },
        },
      ),
      _unknownOverview: getUnknownPayeeOverviewResource(
        // A new object with each visit, which loads it again.
        computed(() => (_shown()?.id === null ? { ...params() } : undefined)),
        options,
      ),
    };
  }),
  withComputed(({ _shown, _overview, _unknownOverview }) => ({
    status: computed((): LoadStatus => {
      if (_shown()?.id !== null) return statusOf(_overview);
      const status = statusOf(_unknownOverview);
      // It can't be missing: the API answers 404 only if the User has no Workspace of their own.
      return status === 'missing' ? 'failed' : status;
    }),
    /** The payee whose page is open, and never an earlier state of it. */
    payee: computed((): ShownPayee | undefined => {
      if (_shown()?.id !== null) return currentValueOf(_overview);
      const overview = currentValueOf(_unknownOverview);
      return overview && { ...unknownPayee, ...overview };
    }),
  })),
  withProps(({ _shown, payee, status }) => ({
    /** Only what it is called, also while another period of it is loaded or after that failed. */
    named: linkedSignal<
      { shown: ShownPage | undefined; payee: ShownPayee | undefined },
      NamedPayee | undefined
    >({
      source: () => ({ shown: _shown(), payee: payee() }),
      computation: ({ shown, payee }, before) => {
        if (shown?.id === null) return unknownPayee;
        if (payee) return { id: payee.id, name: payee.name };
        return before?.source.shown === shown && status() !== 'missing'
          ? before?.value
          : undefined;
      },
    }).asReadonly(),
  })),
  withProps(({ _shown, payee, days }) => {
    const api = inject(PayeesService);
    return transactionSections(payee, (after) => {
      const id = _shown()?.id ?? null;
      const params = { after, ...days() };
      const options = { timeout: loadTimeoutMs };
      return id === null
        ? api.listMoreUnknownPayeeTransactions(params, options)
        : api.listMorePayeeTransactions(id, params, options);
    });
  }),
  withMethods((store) => ({
    /** Loads a payee's page, or that of the unknown payee for `null`, without showing an earlier one. */
    load: (id: string | null, period: () => Period) =>
      patchState(store, {
        _shown: { id: id === null ? null : toOpened(id).id, period },
      }),
    /** After loading failed. */
    retry: () =>
      store._shown()?.id === null
        ? store._unknownOverview.reload()
        : store._overview.reload(),
    /** For leaving the page: forgets the payee, which may be another User's by the next visit. */
    unload: () => patchState(store, { _shown: undefined }),
  })),
);
