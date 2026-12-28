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
        path: 'recurring-transactions',
        loadChildren: () =>
          import('@kontorfish/recurring-transactions/feature').then(
            (m) => m.recurringTransactionsRoutes,
          ),
      },
      {
        path: 'payees',
        loadChildren: () =>
          import('@kontorfish/payees/feature').then((m) => m.payeesRoutes),
      },
      {
        // The overview at / and the forms for an Account.
        path: '',
        loadChildren: () =>
          import('@kontorfish/accounts/feature').then((m) => m.accountsRoutes),
      },
      {
        // An Account's page and the forms for its transactions. After the Accounts, because /accounts/new isn't an ID.
        path: '',
        loadChildren: () =>
          import('@kontorfish/transactions/feature').then(
            (m) => m.transactionsRoutes,
          ),
      },
      {
        path: '**',
        loadComponent: () => import('./not-found').then((m) => m.NotFound),
        resolve: { translations: loadTranslations(appTranslations) },
      },
    ],
  },
];
