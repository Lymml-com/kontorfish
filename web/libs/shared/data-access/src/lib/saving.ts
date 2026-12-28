import {
  patchState,
  signalStoreFeature,
  type,
  withMethods,
  withState,
} from '@ngrx/signals';
import { catchError, firstValueFrom, Observable, of, throwError } from 'rxjs';
import { InputError, readInputErrors } from './input-errors';
import { isNotFound, isOutcomeUnknown, isOutdated } from './outcome';

/** Why something new wasn't saved. */
export type SaveError =
  /** `maybeSaved`: no answer came. Trying again right away could save something new twice. */
  { reason: 'notSaved' | 'maybeSaved' } | InputError;

/** Why something new, or changes to what was opened before, weren't saved. */
export type EditError =
  | SaveError
  /** What was to be edited has been deleted in the meantime. */
  | { reason: 'missing' }
  /** It has changed since it was opened, so it was neither saved nor deleted. */
  | { reason: 'outdated' };

/** Why something wasn't saved or deleted. */
export type SavingError =
  | EditError
  /** `maybeDeleted`: no answer came. */
  | { reason: 'notDeleted' | 'maybeDeleted' };

/**
 * Saving and deleting for a form: `saving` while a request runs, and `errors` for why the last attempt failed. A
 * success, or a request without an answer, calls the store's `_loadIfShown`, for a page that was opened before it was
 * finished. `ownError` is what the store's own `errorsOf` can say in addition, given as a value like in `withEntities`:
 * with an explicit type argument, `signalStore` can't infer the store's type.
 */
export function withSaving<OwnError = never>(_own?: { ownError: OwnError }) {
  type Failure = SavingError | OwnError;
  return signalStoreFeature(
    { methods: type<{ _loadIfShown: () => void }>() },
    withState({ saving: false, errors: [] as Failure[] }),
    withMethods((store) => {
      const send = async (
        request: Observable<unknown>,
        unanswered: SavingError,
        errorsOf: (error: unknown) => Failure[],
      ): Promise<boolean> => {
        const errors: Failure[] = [];
        patchState(store, { saving: true, errors });
        try {
          await firstValueFrom(request);
          store._loadIfShown();
          return true;
        } catch (error) {
          const unknown = isOutcomeUnknown(error);
          if (unknown) store._loadIfShown();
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
        /** Resolves to whether it was saved. `errorsOf` says why it was rejected. */
        _save: (
          request: Observable<unknown>,
          errorsOf: (error: unknown) => Failure[],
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
            (error) => [
              { reason: isOutdated(error) ? 'outdated' : 'notDeleted' },
            ],
          ),
      };
    }),
  );
}

/** For saving something new. */
export function saveErrorsOf(error: unknown): SaveError[] {
  return readInputErrors(error) ?? [{ reason: 'notSaved' }];
}

/** For saving what was opened before: it may have been deleted or changed since. */
export function editErrorsOf(error: unknown): EditError[] {
  if (isNotFound(error)) return [{ reason: 'missing' }];
  return isOutdated(error) ? [{ reason: 'outdated' }] : saveErrorsOf(error);
}
