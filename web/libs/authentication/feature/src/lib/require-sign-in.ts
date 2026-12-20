import { computed, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Route, Router } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { LOAD_PAGE } from '@kontorfish/shared/data-access';
import { filter, map, take } from 'rxjs';
import { authenticationRoutes } from './authentication.routes';
import { RETURN_TO } from './return-address';

const onlyWithSession: CanActivateFn = (_, { url }) => {
  const router = inject(Router);
  const store = inject(AuthenticationStore);
  const loadPage = inject(LOAD_PAGE);

  // The session may have expired or been ended in another tab since the last page. On the first page and after
  // the form, the store has only just asked.
  const wasSignedIn =
    store.status() === 'signedIn' && router.navigated && !isForm(router.url);
  if (wasSignedIn) store.checkSession();

  const status = computed(() =>
    store.checkingSession() ? 'loading' : store.status(),
  );
  return toObservable(status).pipe(
    filter((status) => status !== 'loading'),
    take(1),
    map((status) => {
      if (status === 'signedIn') return true;
      if (wasSignedIn && status === 'signedOut') {
        // Not through the router: stores may still hold the User's data. The server redirects to the form.
        loadPage(url);
        return false;
      }
      // While the API is unreachable, the sign-in page says so and offers to try again.
      const form = status === 'noUser' ? '/sign-up' : '/sign-in';
      const queryParams = url === '/' ? {} : { [RETURN_TO]: url };
      return router.createUrlTree([form], { queryParams });
    }),
  );
};

const isForm = (url: string) =>
  authenticationRoutes.some(({ path }) => url.split('?')[0] === `/${path}`);

/**
 * Spread into a route, it leads signed-out visitors to the sign-up or sign-in form, which brings them back afterwards.
 * `always` makes it check every navigation, also between the route's child pages.
 */
export const requireSignIn: Pick<
  Route,
  'canActivate' | 'runGuardsAndResolvers'
> = { canActivate: [onlyWithSession], runGuardsAndResolvers: 'always' };
