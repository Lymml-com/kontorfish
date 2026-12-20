import { computed, inject } from '@angular/core';
import {
  getPreferencesResource,
  PreferencesService,
} from '@kontorfish/preferences/api-client';
import {
  injectRenderedAddress,
  InputError,
  Preferences,
  readInputErrors,
} from '@kontorfish/shared/data-access';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { firstValueFrom } from 'rxjs';

// A hung API must not hold up server-side rendering.
const loadTimeoutMs = 5_000;
// For requests a User is waiting for.
const saveTimeoutMs = 10_000;

export type PreferencesStatus = 'loading' | 'failed' | 'loaded';

/** Why the Preferences weren't saved. */
export type PreferencesError = { reason: 'notSaved' } | InputError;

/** For the page that changes the Preferences. Everything else uses the tokens such as `LANGUAGE`. */
export const PreferencesStore = signalStore(
  withState({
    saving: false,
    /** Why the last attempt to save failed. */
    errors: [] as PreferencesError[],
    _opened: false,
    // Counts up, so that loading again is a new request. Unlike `reload()`, that drops the old value.
    _loads: 0,
  }),
  withProps(({ _loads }) => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _api: inject(PreferencesService),
      _saved: getPreferencesResource({
        request: (request) => {
          _loads();
          return { ...atRenderedAddress(request), timeout: loadTimeoutMs };
        },
      }),
    };
  }),
  withComputed(({ _saved }) => ({
    status: computed((): PreferencesStatus => {
      if (_saved.isLoading()) return 'loading';
      return _saved.hasValue() ? 'loaded' : 'failed';
    }),
    preferences: computed((): Preferences | undefined =>
      !_saved.isLoading() && _saved.hasValue() ? _saved.value() : undefined,
    ),
  })),
  withMethods((store) => ({
    /** For opening the page, which must not show the state of an earlier visit. */
    open: () => {
      // The first time, the resource has already started, with what the server has rendered. Starting it again would
      // replace that with "Loading…".
      const loads = store._opened() ? store._loads() + 1 : store._loads();
      patchState(store, { _opened: true, _loads: loads, errors: [] });
    },
    load: () => patchState(store, { _loads: store._loads() + 1 }),
    /** Resolves to whether the Preferences were saved. They apply once the page is loaded anew. */
    save: async (preferences: Preferences): Promise<boolean> => {
      patchState(store, { saving: true, errors: [] });
      try {
        await firstValueFrom(
          store._api.savePreferences(preferences, { timeout: saveTimeoutMs }),
        );
        return true;
      } catch (error) {
        patchState(store, {
          errors: readInputErrors(error) ?? [{ reason: 'notSaved' }],
        });
        return false;
      } finally {
        patchState(store, { saving: false });
      }
    },
  })),
);
