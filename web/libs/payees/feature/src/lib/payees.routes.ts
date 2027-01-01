import { Route } from '@angular/router';
import { PayeePageStore, PayeesStore } from '@kontorfish/payees/data-access';
import { payeesTranslations } from '@kontorfish/payees/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { EditPayeePage } from './edit-payee-page/edit-payee-page';
import { PayeePage } from './payee-page/payee-page';
import { PayeesPage } from './payees-page/payees-page';

// The list and the form share one store, so that the list shows a new name. The route provides the stores, not a page: a
// component's own providers would win over the fake that a story or test provides.
export const payeesRoutes: Route[] = [
  {
    path: '',
    providers: [PayeesStore, PayeePageStore],
    resolve: { translations: loadTranslations(payeesTranslations) },
    children: [
      { path: '', pathMatch: 'full', component: PayeesPage },
      // Without an ID, the page is about the unknown payee. Before the next one, which would take it for an ID.
      { path: 'unknown', component: PayeePage },
      { path: ':payeeId', component: PayeePage },
      { path: ':payeeId/edit', component: EditPayeePage },
    ],
  },
];
