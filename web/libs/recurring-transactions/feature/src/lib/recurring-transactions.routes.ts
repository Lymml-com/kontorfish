import { Route } from '@angular/router';
import { RecurringTransactionsStore } from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { EditRecurringTransactionPage } from './edit-recurring-transaction-page/edit-recurring-transaction-page';
import { NewRecurringTransactionPage } from './new-recurring-transaction-page/new-recurring-transaction-page';
import { RecurringTransactionsPage } from './recurring-transactions-page/recurring-transactions-page';

// The pages share one store, so that the list shows what the form has saved. The route provides it, not a page: a
// component's own providers would win over the fake that a story or test provides.
export const recurringTransactionsRoutes: Route[] = [
  {
    path: '',
    providers: [RecurringTransactionsStore],
    resolve: {
      translations: loadTranslations(recurringTransactionsTranslations),
    },
    children: [
      { path: '', pathMatch: 'full', component: RecurringTransactionsPage },
      { path: 'new', component: NewRecurringTransactionPage },
      {
        path: ':recurringTransactionId/edit',
        component: EditRecurringTransactionPage,
      },
    ],
  },
];
