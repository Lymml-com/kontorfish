import { saveTimeoutMs } from '@kontorfish/shared/data-access';
import {
  AddStartingBalanceRequest,
  EditStartingBalanceRequest,
} from '@kontorfish/transactions/api-client';
import { signalStore, withMethods } from '@ngrx/signals';
import { withAccountChoice } from './account-choice';
import { editErrorsOf, saveErrorsOf, withTransactionSaving } from './saving';

/** What a User enters for a starting balance. The amount is `null` if there is none that can be read. */
export type StartingBalanceInput = Omit<AddStartingBalanceRequest, 'timeZone'>;

/** Replaces what was saved, unless it has changed since the `version` that was opened. */
export type StartingBalanceCorrection = Omit<
  EditStartingBalanceRequest,
  'timeZone'
>;

/** The forms to add and correct an Account's starting balance. Its page is `TransactionPageStore`'s, which also deletes it. */
export const StartingBalanceStore = signalStore(
  withAccountChoice(),
  withTransactionSaving(),
  withMethods((store) => ({
    /** Loads the Account for the form to add one. `formStatus` is `missing` if there is no such Account. */
    openForm: (accountId: string) => {
      store._loadAccounts(accountId);
      store._clearErrors();
    },
    /** For the form to correct one, which must not show why an earlier attempt failed. */
    openCorrection: () => store._clearErrors(),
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
  })),
);
