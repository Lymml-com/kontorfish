import { Route } from '@angular/router';
import { HealthStore } from '@kontorfish/health/data-access';
import { HealthPage } from './health-page/health-page';

// The route provides the store, not the page: a component's own providers would win over the
// fake that a story or test provides.
export const healthRoutes: Route[] = [
  { path: '', component: HealthPage, providers: [HealthStore] },
];
