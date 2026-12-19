import { Route } from '@angular/router';
import { authenticationRoutes } from '@kontorfish/authentication/feature';

export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    loadChildren: () =>
      import('@kontorfish/health/feature').then((m) => m.healthRoutes),
  },
  ...authenticationRoutes,
];
