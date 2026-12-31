import { HttpResourceRef } from '@angular/common/http';
import { computed, Signal } from '@angular/core';
import {
  patchState,
  signalStoreFeature,
  type,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { Observable } from 'rxjs';
import { injectLoadOptions, LoadOptions } from './load-options';
import { Opened, statusOf, toOpened } from './resources';
import { DeletionError, withDeleting } from './saving';

/**
 * A page with the details of one thing, which can be deleted there. `resourceOf` loads it by its ID. The store itself
 * gives `_details` a name and deletes with `_delete`.
 */
export function withDetailsPage<Details extends object>(
  resourceOf: (
    id: Signal<string | undefined>,
    options: LoadOptions,
  ) => HttpResourceRef<Details | undefined>,
) {
  return signalStoreFeature(
    { methods: type<{ _loadIfShown: () => void }>() },
    withState({
      _shown: undefined as Opened | undefined,
      /** What the page showed before a new request, which drops the resource's value. */
      _kept: undefined as Details | undefined,
    }),
    withProps(({ _shown }) => {
      const options = injectLoadOptions();
      return {
        _resource: resourceOf(
          computed(() => _shown()?.id),
          {
            request: (request) => {
              // Read here, because the ID alone stays the same when it is loaded again.
              _shown();
              return options.request(request);
            },
          },
        ),
      };
    }),
    withDeleting(),
    withComputed(({ _resource, _kept, saving, errors }) => ({
      status: computed(() => statusOf(_resource)),
      /** What the page shows. It stays while its current state loads. */
      _details: computed((): Details | undefined => {
        if (_resource.hasValue()) return _resource.value();
        return _resource.isLoading() ? _kept() : undefined;
      }),
      /** While it is being deleted or loaded, so it can't be edited or deleted now. */
      busy: computed(() => saving() || _resource.isLoading()),
      /** Why the last attempt to delete it failed. Not before the state that it is about is shown. */
      deletionError: computed((): DeletionError | null =>
        _resource.isLoading() ? null : (errors()[0] ?? null),
      ),
    })),
    withMethods((store) => {
      const reload = (): boolean => {
        const isSent = store._resource.reload();
        if (isSent) patchState(store, { _kept: undefined });
        return isSent;
      };
      const show = (_shown: Opened | undefined) => {
        patchState(store, { _shown, _kept: undefined });
        store._clearErrors();
      };
      return {
        /** Loads the page for an ID, without showing an earlier one. */
        load: (id: string) => show(toOpened(id)),
        /** Loads the current state of the open page, which stays until then, so that its buttons keep the focus. */
        reload: () => {
          reload();
        },
        /** For leaving the page: forgets what it shows, which may be another User's by the next visit. */
        unload: () => show(undefined),
        /** For editing it, after which why it wasn't deleted no longer matters. */
        forgetDeletion: () => store._clearErrors(),
        /** After saving, for the page that is open by then. What it shows stays until then, like for `reload`. */
        loadIfShown: () => {
          const shown = store._shown();
          // A request that is still running may have been answered before the save, so it is sent again.
          if (shown && !reload()) {
            patchState(store, {
              _shown: { ...shown },
              _kept: store._details(),
            });
          }
        },
      };
    }),
    withMethods((store) => ({
      /**
       * Resolves to whether it is gone, also if it already was. If it has changed since it was loaded, nothing is
       * deleted, and the page loads its current state.
       */
      _delete: async (request: Observable<unknown>): Promise<boolean> => {
        const isGone = await store._remove(request);
        if (store.errors().includes('outdated')) store.reload();
        return isGone;
      },
    })),
  );
}
