import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    loadChildren: () =>
      import('@kontorfish/health/feature').then((m) => m.healthRoutes),
  },
  {
    path: '',
    loadChildren: () =>
      import('@kontorfish/authentication/feature').then(
        (m) => m.authenticationRoutes,
      ),
  },
];
