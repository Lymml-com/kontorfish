import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  {
    path: '',
    loadChildren: () =>
      import('@kontorfish/health/feature').then((m) => m.healthRoutes),
  },
];
