import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateChildFn, Router } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { filter, map, take } from 'rxjs';
import { RETURN_TO } from './return-address';

/**
 * Leads signed-out visitors to the sign-up or sign-in form, which brings them back afterwards. It belongs in
 * `canActivateChild`: unlike `canActivate`, that also runs when the visitor moves between the child pages.
 */
export const requireSignIn: CanActivateChildFn = (_, { url }) => {
  const router = inject(Router);
  return toObservable(inject(AuthenticationStore).status).pipe(
    filter((status) => status !== 'loading'),
    take(1),
    map((status) => {
      if (status === 'signedIn') return true;
      // While the API is unreachable, the sign-in page says so and offers to try again.
      const form = status === 'noUser' ? '/sign-up' : '/sign-in';
      const queryParams = url === '/' ? {} : { [RETURN_TO]: url };
      return router.createUrlTree([form], { queryParams });
    }),
  );
};
