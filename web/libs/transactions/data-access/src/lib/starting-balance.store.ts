import { computed } from '@angular/core';
import {
  currentValueOf,
  injectRenderedAddress,
  loadTimeoutMs,
  Opened,
  saveTimeoutMs,
  statusOf,
  toOpened,
} from '@kontorfish/shared/data-access';
import {
  AddStartingBalanceRequest,
  EditStartingBalanceRequest,
  getStartingBalanceResource,
  GetStartingBalanceResponse,
} from '@kontorfish/transactions/api-client';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { withAccountChoice } from './account-choice';
import { editErrorsOf, saveErrorsOf, withTransactionSaving } from './saving';

/** The opening transaction of an Account, with the Account, to correct. */
export type OpenedStartingBalance = GetStartingBalanceResponse;

/** What a User enters for a starting balance. The amount is `null` if there is none that can be read. */
export type StartingBalanceInput = Omit<AddStartingBalanceRequest, 'timeZone'>;

/** Replaces what was saved, unless it has changed since the `version` that was opened. */
export type StartingBalanceCorrection = Omit<
  EditStartingBalanceRequest,
  'timeZone'
>;

/** The forms to add, correct and delete an Account's starting balance. */
export const StartingBalanceStore = signalStore(
  withState({ _startingBalanceOf: undefined as Opened | undefined }),
  withAccountChoice(),
  withTransactionSaving(),
  withProps(({ _startingBalanceOf }) => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _startingBalance: getStartingBalanceResource(
        computed(() => _startingBalanceOf()?.id),
        {
          request: (request) => {
            // Read here, because the ID alone stays the same when it is loaded again.
            _startingBalanceOf();
            return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
          },
        },
      ),
    };
  }),
  withComputed(({ _startingBalance }) => ({
    /** `missing` also if the Account has no starting balance. */
    startingBalanceStatus: computed(() => statusOf(_startingBalance)),
    /** The starting balance whose form is open. */
    startingBalance: computed((): OpenedStartingBalance | undefined =>
      currentValueOf(_startingBalance),
    ),
  })),
  withMethods((store) => ({
    /** Loads the Account for the form to add one. `formStatus` is `missing` if there is no such Account. */
    openForm: (accountId: string) => {
      store._loadAccounts(accountId);
      store._clearErrors();
    },
    /** Loads an Account's starting balance for its form, which must not show why an earlier one failed. */
    openStartingBalance: (accountId: string) => {
      patchState(store, { _startingBalanceOf: toOpened(accountId) });
      store._clearErrors();
    },
    /** Resolves to whether it was saved. An Account has at most one. */
    addStartingBalance: (
      accountId: string,
      startingBalance: StartingBalanceInput,
    ): Promise<boolean> =>
      store._save(
        store._inTimeZone((timeZone) =>
          store._api.addStartingBalance(
            accountId,
            { ...startingBalance, timeZone },
            { timeout: saveTimeoutMs },
          ),
        ),
        saveErrorsOf,
      ),
    /** Resolves to whether the correction was saved. */
    editStartingBalance: (
      accountId: string,
      startingBalance: StartingBalanceCorrection,
    ): Promise<boolean> =>
      store._save(
        store._inTimeZone((timeZone) =>
          store._api.editStartingBalance(
            accountId,
            { ...startingBalance, timeZone },
            { timeout: saveTimeoutMs },
          ),
        ),
        editErrorsOf,
      ),
    /**
     * Resolves to whether the Account has none any more, also if it had none. `version` is that of the opened starting
     * balance.
     */
    deleteStartingBalance: (
      accountId: string,
      version: number,
    ): Promise<boolean> =>
      store._remove(
        store._api.deleteStartingBalance(
          accountId,
          { version },
          { timeout: saveTimeoutMs },
        ),
      ),
  })),
);
