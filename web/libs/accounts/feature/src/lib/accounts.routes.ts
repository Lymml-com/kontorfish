import { Route } from '@angular/router';
import { AccountsStore } from '@kontorfish/accounts/data-access';
import { accountsTranslations } from '@kontorfish/accounts/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { CreateAccountPage } from './create-account-page/create-account-page';
import { EditAccountPage } from './edit-account-page/edit-account-page';
import { OverviewPage } from './overview-page/overview-page';

// The pages share one store, so that the overview shows what a form has saved. The route provides it, not a page: a
// component's own providers would win over the fake that a story or test provides.
export const accountsRoutes: Route[] = [
  {
    path: '',
    providers: [AccountsStore],
    resolve: { translations: loadTranslations(accountsTranslations) },
    children: [
      { path: '', pathMatch: 'full', component: OverviewPage },
      { path: 'accounts/new', component: CreateAccountPage },
      { path: 'accounts/:accountId/edit', component: EditAccountPage },
    ],
  },
];
