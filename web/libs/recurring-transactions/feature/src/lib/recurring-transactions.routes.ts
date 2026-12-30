import { Route } from '@angular/router';
import {
  RecurringTransactionListStore,
  RecurringTransactionPageStore,
  RecurringTransactionsStore,
} from '@kontorfish/recurring-transactions/data-access';
import { recurringTransactionsTranslations } from '@kontorfish/recurring-transactions/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { EditRecurringTransactionPage } from './edit-recurring-transaction-page/edit-recurring-transaction-page';
import { NewRecurringTransactionPage } from './new-recurring-transaction-page/new-recurring-transaction-page';
import { RecurringTransactionPage } from './recurring-transaction-page/recurring-transaction-page';
import { RecurringTransactionsPage } from './recurring-transactions-page/recurring-transactions-page';

// The pages share these stores, so that the list and the details show what the form has saved. The route provides them,
// not a page: a component's own providers would win over the fake that a story or test provides.
export const recurringTransactionsRoutes: Route[] = [
  {
    path: '',
    providers: [
      RecurringTransactionListStore,
      RecurringTransactionPageStore,
      RecurringTransactionsStore,
    ],
    resolve: {
      translations: loadTranslations(recurringTransactionsTranslations),
    },
    children: [
      { path: '', pathMatch: 'full', component: RecurringTransactionsPage },
      { path: 'new', component: NewRecurringTransactionPage },
      { path: ':recurringTransactionId', component: RecurringTransactionPage },
      {
        path: ':recurringTransactionId/edit',
        component: EditRecurringTransactionPage,
      },
    ],
  },
];
