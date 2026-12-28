import { Route } from '@angular/router';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { PayeesPage } from './payees-page/payees-page';

// The route provides the store, not a page: a component's own providers would win over the fake that a story or test
// provides.
export const payeesRoutes: Route[] = [
  {
    path: '',
    providers: [PayeesStore],
    resolve: { translations: loadTranslations(payeesTranslations) },
    children: [{ path: '', pathMatch: 'full', component: PayeesPage }],
  },
];
