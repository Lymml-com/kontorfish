import { Route } from '@angular/router';
import {
  authenticationRoutes,
  requireSignIn,
} from '@kontorfish/authentication/feature';
import { loadTranslations } from '@kontorfish/shared/ui';
import { appTranslations } from './translations/app.translations';

export const appRoutes: Route[] = [
  ...authenticationRoutes,
  {
    // Every page belongs in here, so that nothing is visible without signing in.
    path: '',
    ...requireSignIn,
    children: [
      {
        path: 'health',
        loadChildren: () =>
          import('@kontorfish/health/feature').then((m) => m.healthRoutes),
      },
      {
        path: 'user/preferences',
        loadChildren: () =>
          import('@kontorfish/preferences/feature').then(
            (m) => m.preferencesRoutes,
          ),
      },
      {
        // The overview at / and the pages below /accounts.
        path: '',
        loadChildren: () =>
          import('@kontorfish/accounts/feature').then((m) => m.accountsRoutes),
      },
      {
        path: '**',
        loadComponent: () => import('./not-found').then((m) => m.NotFound),
        resolve: { translations: loadTranslations(appTranslations) },
      },
    ],
  },
];
