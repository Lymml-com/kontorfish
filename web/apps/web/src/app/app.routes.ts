import { Route } from '@angular/router';
import {
  authenticationRoutes,
  requireSignIn,
} from '@kontorfish/authentication/feature';

export const appRoutes: Route[] = [
  ...authenticationRoutes,
  {
    // Every page belongs in here, so that nothing is visible without signing in.
    path: '',
    canActivateChild: [requireSignIn],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadChildren: () =>
          import('@kontorfish/health/feature').then((m) => m.healthRoutes),
      },
      {
        path: '**',
        loadComponent: () => import('./not-found').then((m) => m.NotFound),
      },
    ],
  },
];
