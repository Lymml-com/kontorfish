import { HttpErrorResponse, HttpResourceRequest } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import {
  AuthenticationService,
  getApiManageInfoResource,
  getUserExistsResource,
} from '@kontorfish/authentication/api-client';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { catchError, EMPTY, exhaustMap, finalize, switchMap, tap } from 'rxjs';

// A hung API must not hold up server-side rendering.
const request = (base: HttpResourceRequest): HttpResourceRequest => ({
  ...base,
  timeout: 5_000,
});

/** `noUser` is a new instance, where sign-up is still open. */
export type AuthenticationStatus =
  | 'loading'
  | 'unreachable'
  | 'noUser'
  | 'signedOut'
  | 'signedIn';

export interface Credentials {
  email: string;
  password: string;
}

export const AuthenticationStore = signalStore(
  withState({ signingUp: false, signUpErrors: [] as string[] }),
  withProps(() => ({
    _api: inject(AuthenticationService),
    _userExists: getUserExistsResource({ request }),
    _signedInUser: getApiManageInfoResource({ request }),
  })),
  withComputed(({ _userExists, _signedInUser }) => ({
    status: computed((): AuthenticationStatus => {
      if (_userExists.hasValue() && !_userExists.value().userExists) {
        return 'noUser';
      }
      if (_signedInUser.hasValue()) return 'signedIn';
      if (_userExists.isLoading() || _signedInUser.isLoading()) {
        return 'loading';
      }
      return _userExists.hasValue() && isSignedOut(_signedInUser.error())
        ? 'signedOut'
        : 'unreachable';
    }),
    email: computed(() =>
      _signedInUser.hasValue() ? _signedInUser.value().email : null,
    ),
  })),
  withMethods((store) => ({
    load: () => {
      store._userExists.reload();
      store._signedInUser.reload();
    },
    /** Creates the first User and signs them in. */
    signUp: rxMethod<Credentials>(
      exhaustMap((credentials) => {
        patchState(store, { signingUp: true, signUpErrors: [] });
        const signIn = () =>
          // Without useCookies the API would answer with tokens.
          store._api.postApiLogin(credentials, { useCookies: true }).pipe(
            tap(() => store._signedInUser.reload()),
            catchError(() => {
              patchState(store, {
                signUpErrors: ["You're signed up, but signing in failed."],
              });
              return EMPTY;
            }),
          );
        return store._api.postApiRegister(credentials).pipe(
          tap(() => store._userExists.set({ userExists: true })),
          switchMap(signIn),
          catchError((error: unknown) => {
            // Someone else signed up first, which closed sign-up.
            if (hasStatus(error, 403)) {
              store._userExists.set({ userExists: true });
            } else {
              patchState(store, { signUpErrors: toMessages(error) });
            }
            return EMPTY;
          }),
          finalize(() => patchState(store, { signingUp: false })),
        );
      }),
    ),
  })),
);

// 404: the session is valid, but its User no longer exists.
function isSignedOut(error: unknown): boolean {
  return hasStatus(error, 401) || hasStatus(error, 404);
}

function hasStatus(error: unknown, status: number): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === status;
}

/** The API explains a rejected email address or password itself. */
function toMessages(error: unknown): string[] {
  const errors = hasStatus(error, 400) ? error.error?.errors : undefined;
  return errors
    ? Object.values<string[]>(errors).flat()
    : ["Kontorfish couldn't be reached. Try again in a moment."];
}
