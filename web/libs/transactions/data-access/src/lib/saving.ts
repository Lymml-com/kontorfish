import { inject } from '@angular/core';
import {
  injectInTimeZone,
  isNotFound,
  readInputErrors,
  saveErrorsOf as savingErrorsOf,
  SavingError,
  withSaving,
} from '@kontorfish/shared/data-access';
import { TransactionsService } from '@kontorfish/transactions/api-client';
import { signalStoreFeature, withMethods, withProps } from '@ngrx/signals';
import { AccountPageStore } from './account-page.store';

/**
 * Saving would put a transaction before the starting balance, which may already include it. Sending it again with
 * `acceptBeforeStart` saves it anyway. `start` is the day the Account starts, such as `2026-12-01`.
 */
interface BeforeStartError {
  reason: 'beforeStart';
  start: string;
}

/** Why a transaction or starting balance wasn't saved or deleted. */
export type TransactionsError = SavingError | BeforeStartError;

/**
 * Saving and deleting for a form, which loads the Account's page again if one is shown. `OwnError` is what only the
 * store's own `errorsOf` can say.
 */
export function withTransactionSaving<OwnError = never>() {
  return signalStoreFeature(
    withProps(() => ({
      _api: inject(TransactionsService),
      _inTimeZone: injectInTimeZone(),
    })),
    withMethods((_store, page = inject(AccountPageStore)) => ({
      _loadIfShown: () => page.loadIfShown(),
    })),
    withSaving<BeforeStartError | OwnError>(),
  );
}

/** For saving something new. */
export function saveErrorsOf(error: unknown): TransactionsError[] {
  // The API sends it only once the input is valid, so it comes alone.
  const warning = readInputErrors(error)?.find(
    ({ code }) => code === 'date.beforeStart',
  );
  return warning
    ? [{ reason: 'beforeStart', start: String(warning.params?.['start']) }]
    : savingErrorsOf(error);
}

/** For saving what was opened before: it may have been deleted since. */
export function editErrorsOf(error: unknown): TransactionsError[] {
  return isNotFound(error) ? [{ reason: 'missing' }] : saveErrorsOf(error);
}
