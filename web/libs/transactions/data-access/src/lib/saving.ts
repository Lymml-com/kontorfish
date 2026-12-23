import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import {
  injectInTimeZone,
  InputError,
  isOutcomeUnknown,
  readInputErrors,
} from '@kontorfish/shared/data-access';
import { TransactionsService } from '@kontorfish/transactions/api-client';
import {
  patchState,
  signalStoreFeature,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { catchError, firstValueFrom, Observable, of, throwError } from 'rxjs';
import { AccountPageStore } from './account-page.store';

/** Why a transaction or starting balance wasn't saved or deleted. */
export type TransactionsError =
  /** `maybeSaved`: no answer came. Trying again right away could record the transaction twice. */
  | { reason: 'notSaved' | 'maybeSaved' }
  | { reason: 'notDeleted' | 'maybeDeleted' }
  /** What was to be edited has been deleted in the meantime. */
  | { reason: 'missing' }
  /**
   * Saving would put a transaction before the starting balance, which may already include it. Sending it again with
   * `acceptBeforeStart` saves it anyway. `start` is the day the Account starts, such as `2026-12-01`.
   */
  | { reason: 'beforeStart'; start: string }
  | InputError;

/**
 * Saving and deleting for a form: `saving` while a request runs, and `errors` for why the last attempt failed. A
 * success, or a request without an answer, loads the Account's page again if one is shown.
 */
export function withSaving() {
  return signalStoreFeature(
    withState({ saving: false, errors: [] as TransactionsError[] }),
    withProps(() => ({
      _api: inject(TransactionsService),
      _inTimeZone: injectInTimeZone(),
      _page: inject(AccountPageStore),
    })),
    withMethods((store) => {
      /** Resolves to whether the request succeeded. `errorsOf` says why it was rejected. */
      const send = async (
        request: Observable<unknown>,
        unanswered: TransactionsError,
        errorsOf: (error: unknown) => TransactionsError[],
      ): Promise<boolean> => {
        const errors: TransactionsError[] = [];
        patchState(store, { saving: true, errors });
        try {
          await firstValueFrom(request);
          store._page.loadIfShown();
          return true;
        } catch (error) {
          const unknown = isOutcomeUnknown(error);
          if (unknown) store._page.loadIfShown();
          // Opening a form replaces the array, and that form must not show why an earlier one failed.
          if (store.errors() === errors) {
            patchState(store, {
              errors: unknown ? [unanswered] : errorsOf(error),
            });
          }
          return false;
        } finally {
          patchState(store, { saving: false });
        }
      };

      return {
        /** For opening a form, which must not show why an earlier one failed. */
        _clearErrors: () => patchState(store, { errors: [] }),
        /** Resolves to whether it was saved. */
        _save: (
          request: Observable<unknown>,
          errorsOf = saveErrorsOf,
        ): Promise<boolean> =>
          send(request, { reason: 'maybeSaved' }, errorsOf),
        /** Resolves to whether it is gone, also if it already was. */
        _remove: (request: Observable<unknown>): Promise<boolean> =>
          send(
            request.pipe(
              catchError((error) =>
                isNotFound(error) ? of(null) : throwError(() => error),
              ),
            ),
            { reason: 'maybeDeleted' },
            () => [{ reason: 'notDeleted' }],
          ),
      };
    }),
  );
}

/** For saving what was opened before: it may have been deleted since. */
export function editErrorsOf(error: unknown): TransactionsError[] {
  return isNotFound(error) ? [{ reason: 'missing' }] : saveErrorsOf(error);
}

function saveErrorsOf(error: unknown): TransactionsError[] {
  const errors = readInputErrors(error);
  if (!errors) return [{ reason: 'notSaved' }];
  // The API sends it only once the input is valid, so it comes alone.
  const warning = errors.find(({ code }) => code === 'date.beforeStart');
  return warning
    ? [{ reason: 'beforeStart', start: String(warning.params?.['start']) }]
    : errors;
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}
