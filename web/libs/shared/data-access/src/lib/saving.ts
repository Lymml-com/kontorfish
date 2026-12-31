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
  /** It has changed since it was opened, so it wasn't saved. */
  | { reason: 'outdated' };

/** Why something wasn't deleted. `maybeDeleted`: no answer came. `outdated`: it has changed since it was loaded. */
export type DeletionError = 'notDeleted' | 'maybeDeleted' | 'outdated';

/**
 * Sending a request: `saving` while it runs, and `errors` for why the last attempt failed. A success, or a request
 * without an answer, calls the store's `_loadIfShown`, for a page that was opened before it was finished.
 */
function withSending<Failure>() {
  return signalStoreFeature(
    { methods: type<{ _loadIfShown: () => void }>() },
    withState({ saving: false, errors: [] as Failure[] }),
    withMethods((store) => ({
      /** For opening a form or page, which must not show why an earlier attempt failed. */
      _clearErrors: () => patchState(store, { errors: [] }),
      /** Resolves to whether it succeeded. `unanswered` is the error if no answer came. */
      _send: async (
        request: Observable<unknown>,
        unanswered: Failure,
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
      },
    })),
  );
}

/**
 * Saving for a form. `ownError` is what the store's own `errorsOf` can say in addition, given as a value like in
 * `withEntities`: with an explicit type argument, `signalStore` can't infer the store's type.
 */
export function withSaving<OwnError = never>(_own?: { ownError: OwnError }) {
  type Failure = EditError | OwnError;
  return signalStoreFeature(
    { methods: type<{ _loadIfShown: () => void }>() },
    withSending<Failure>(),
    withMethods((store) => ({
      /** Resolves to whether it was saved. `errorsOf` says why it was rejected. */
      _save: (
        request: Observable<unknown>,
        errorsOf: (error: unknown) => Failure[],
      ): Promise<boolean> =>
        store._send(request, { reason: 'maybeSaved' }, errorsOf),
    })),
  );
}

/** Deleting what a page shows. */
export function withDeleting() {
  return signalStoreFeature(
    { methods: type<{ _loadIfShown: () => void }>() },
    withSending<DeletionError>(),
    withMethods((store) => ({
      /** Resolves to whether it is gone, also if it already was. */
      _remove: (request: Observable<unknown>): Promise<boolean> =>
        store._send(
          request.pipe(
            catchError((error) =>
              isNotFound(error) ? of(null) : throwError(() => error),
            ),
          ),
          'maybeDeleted',
          (error) => [isOutdated(error) ? 'outdated' : 'notDeleted'],
        ),
    })),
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
