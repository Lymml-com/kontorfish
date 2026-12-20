import { HttpErrorResponse, HttpResourceRequest } from '@angular/common/http';
import { computed, inject, makeStateKey, TransferState } from '@angular/core';
import {
  AuthenticationService,
  getApiManageInfoResource,
  getUserExistsResource,
  InfoResponse,
} from '@kontorfish/authentication/api-client';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import {
  catchError,
  EMPTY,
  exhaustMap,
  finalize,
  firstValueFrom,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';

// A hung API must not hold up server-side rendering.
const request = (base: HttpResourceRequest): HttpResourceRequest => ({
  ...base,
  timeout: 5_000,
});

// For requests a User is waiting for. Checking a password takes a while on slow hardware.
const timeout = 10_000;

// Angular hands API responses over to the browser itself, but not errors such as the 401 for signed-out visitors.
// Starting as `loading` instead would replace the server-rendered page, including a half-filled form.
const RENDERED = makeStateKey<{
  userExists: boolean;
  signedInUser: InfoResponse | null;
} | null>('AuthenticationStore');

/** `noUser` is a new instance, where sign-up is still open. */
export type AuthenticationStatus =
  | 'loading'
  | 'unreachable'
  | 'noUser'
  | 'signedOut'
  | 'signedIn';

/** Why signing up or in failed. */
export type AuthenticationError =
  /** `signInFailed`: the sign-up itself worked. */
  | { reason: 'signInFailed' | 'signUpClosed' | 'unreachable' }
  /** Or sign-in is locked: the API doesn't say which, so that nobody learns which addresses exist. */
  | { reason: 'wrongCredentials' }
  /** The API's own explanation, in English. */
  | { reason: 'explained'; explanation: string };

export interface Credentials {
  email: string;
  password: string;
}

export const AuthenticationStore = signalStore(
  withState({
    /** A sign-up or sign-in is being sent; `errors` says why the last one failed. */
    submitting: false,
    errors: [] as AuthenticationError[],
    signingOut: false,
    signOutFailed: false,
  }),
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
      // `local`: signOut has cleared the User.
      const signedOut =
        _signedInUser.status() === 'local' ||
        isSignedOut(_signedInUser.error());
      return _userExists.hasValue() && signedOut ? 'signedOut' : 'unreachable';
    }),
    checkingSession: computed(() => _signedInUser.status() === 'reloading'),
    email: computed(() =>
      _signedInUser.hasValue() ? _signedInUser.value().email : null,
    ),
  })),
  withMethods((store) => {
    const signIn = (credentials: Credentials) =>
      store._api
        // Without useCookies the API would answer with tokens.
        .postApiLogin(credentials, { useCookies: true }, { timeout })
        .pipe(tap(() => store._signedInUser.reload()));
    const setUserExists = () => store._userExists.set({ userExists: true });

    return {
      load: () => {
        store._userExists.reload();
        store._signedInUser.reload();
      },
      /** Asks the API whether the session still exists. Until it answers, `checkingSession` is true and `status` stays. */
      checkSession: () => {
        store._signedInUser.reload();
      },
      /** Creates the first User and signs them in. */
      signUp: rxMethod<Credentials>(
        exhaustMap((credentials) => {
          patchState(store, { submitting: true, errors: [] });
          return store._api.postApiRegister(credentials, { timeout }).pipe(
            tap(setUserExists),
            switchMap(() =>
              signIn(credentials).pipe(
                catchError(() => {
                  patchState(store, {
                    errors: [{ reason: 'signInFailed' }],
                  });
                  return EMPTY;
                }),
              ),
            ),
            catchError((error: unknown) => {
              patchState(store, { errors: toSignUpErrors(error) });
              if (hasStatus(error, 403)) setUserExists();
              return EMPTY;
            }),
            finalize(() => patchState(store, { submitting: false })),
          );
        }),
      ),
      signIn: rxMethod<Credentials>(
        exhaustMap((credentials) => {
          patchState(store, { submitting: true, errors: [] });
          return signIn(credentials).pipe(
            catchError((error: unknown) => {
              patchState(store, {
                errors: [
                  {
                    reason: hasStatus(error, 401)
                      ? 'wrongCredentials'
                      : 'unreachable',
                  },
                ],
              });
              return EMPTY;
            }),
            finalize(() => patchState(store, { submitting: false })),
          );
        }),
      ),
      /** Ends the session in this browser. Resolves to whether the User is signed out. */
      signOut: async (): Promise<boolean> => {
        patchState(store, { signingOut: true, signOutFailed: false });
        const signedOut = await firstValueFrom(
          store._api.signOut({}, { timeout }).pipe(
            map(() => true),
            // 401: the session had already ended.
            catchError((error: unknown) => of(hasStatus(error, 401))),
          ),
        );
        if (signedOut) {
          setUserExists();
          store._signedInUser.set(undefined);
        }
        patchState(store, { signingOut: false, signOutFailed: !signedOut });
        return signedOut;
      },
    };
  }),
  withHooks({
    onInit: ({ status, _userExists, _signedInUser }) => {
      const transferState = inject(TransferState);
      const rendered = transferState.get(RENDERED, null);
      if (rendered) {
        _userExists.set({ userExists: rendered.userExists });
        _signedInUser.set(rendered.signedInUser ?? undefined);
      }
      // Only the server serializes.
      transferState.onSerialize(RENDERED, () =>
        status() === 'loading' || status() === 'unreachable'
          ? null
          : {
              userExists: status() !== 'noUser',
              signedInUser: _signedInUser.hasValue()
                ? _signedInUser.value()
                : null,
            },
      );
    },
  }),
);

// 404: the session is valid, but its User no longer exists.
function isSignedOut(error: unknown): boolean {
  return hasStatus(error, 401) || hasStatus(error, 404);
}

function hasStatus(error: unknown, status: number): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === status;
}

/** The API explains a rejected email address or password itself. */
function toSignUpErrors(error: unknown): AuthenticationError[] {
  if (hasStatus(error, 403)) {
    return [{ reason: 'signUpClosed' }];
  }
  const errors = hasStatus(error, 400) ? error.error?.errors : undefined;
  return errors
    ? Object.values<string[]>(errors)
        .flat()
        .map((explanation) => ({ reason: 'explained', explanation }))
    : [{ reason: 'unreachable' }];
}
