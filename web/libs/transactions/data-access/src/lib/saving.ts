import { inject } from '@angular/core';
import {
  editErrorsOf as sharedEditErrorsOf,
  injectInTimeZone,
  readInputErrors,
  saveErrorsOf as sharedSaveErrorsOf,
  SavingError,
  withSaving,
} from '@kontorfish/shared/data-access';
import { TransactionsService } from '@kontorfish/transactions/api-client';
import {
  signalStoreFeature,
  type,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { AccountPageStore } from './account-page.store';
import { TransactionPageStore } from './transaction-page.store';

/**
 * Saving would put a transaction before the starting balance, which may already include it. Sending it again with
 * `acceptBeforeStart` saves it anyway. `start` is the day the Account starts, such as `2026-12-01`, and `account` its name if it
 * is a transfer, which can be before the start of either Account.
 */
interface BeforeStartError {
  reason: 'beforeStart';
  start: string;
  account?: string;
}

/**
 * Saving would end a transfer and so delete its other side, which is in `account`. Sending it again with
 * `acceptOtherSideDeletion` does that.
 */
export interface DeletesOtherSideError {
  reason: 'deletesOtherSide';
  account: string;
}

/** Why a transaction or starting balance wasn't saved, or a starting balance wasn't deleted. */
export type TransactionsError = SavingError | BeforeStartError;

/** The same for a transaction that can be one side of a transfer already. */
export type TransactionEditError = TransactionsError | DeletesOtherSideError;

/**
 * Saving and deleting for a form, which loads the page of an Account or a transaction again if one is shown. `OwnError` is what else can be in
 * the way.
 */
export function withTransactionSaving<OwnError = never>() {
  return signalStoreFeature(
    withProps(() => ({
      _api: inject(TransactionsService),
      _inTimeZone: injectInTimeZone(),
    })),
    withMethods(
      (
        _store,
        accountPage = inject(AccountPageStore),
        transactionPage = inject(TransactionPageStore),
      ) => ({
        _loadIfShown: () => {
          accountPage.loadIfShown();
          transactionPage.loadIfShown();
        },
      }),
    ),
    withSaving({ ownError: type<BeforeStartError | OwnError>() }),
  );
}

function beforeStartErrorsOf(error: unknown): BeforeStartError[] | null {
  // The API sends it only once the input is valid, so there is nothing else.
  const warnings = (readInputErrors(error) ?? []).filter(
    ({ code }) => code === 'date.beforeStart',
  );
  if (warnings.length === 0) return null;
  return warnings.map(({ params }) => ({
    reason: 'beforeStart',
    start: String(params?.['start']),
    ...(params?.['account'] === undefined
      ? {}
      : { account: String(params['account']) }),
  }));
}

/** For saving something new. */
export function saveErrorsOf(error: unknown): TransactionsError[] {
  return beforeStartErrorsOf(error) ?? sharedSaveErrorsOf(error);
}

/** For saving what was opened before: it may have been deleted or changed since. */
export function editErrorsOf(error: unknown): TransactionsError[] {
  return beforeStartErrorsOf(error) ?? sharedEditErrorsOf(error);
}

/** The same for a transaction that can be one side of a transfer already. */
export function transactionEditErrorsOf(
  error: unknown,
): TransactionEditError[] {
  const deletion = (readInputErrors(error) ?? []).find(
    ({ code }) => code === 'transfer.deletesOtherSide',
  );
  if (!deletion) return editErrorsOf(error);
  return [
    {
      reason: 'deletesOtherSide',
      account: String(deletion.params?.['account']),
    },
    // Both are sent only once the input is valid, so there is nothing else.
    ...(beforeStartErrorsOf(error) ?? []),
  ];
}
