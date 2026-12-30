import { Route } from '@angular/router';
import { loadTranslations } from '@kontorfish/shared/ui';
import {
  AccountPageStore,
  StartingBalanceStore,
  TransactionPageStore,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { transactionsTranslations } from '@kontorfish/transactions/ui';
import { AccountPage } from './account-page/account-page';
import { EditStartingBalancePage } from './edit-starting-balance-page/edit-starting-balance-page';
import { EditTransactionPage } from './edit-transaction-page/edit-transaction-page';
import { NewStartingBalancePage } from './new-starting-balance-page/new-starting-balance-page';
import { NewTransactionPage } from './new-transaction-page/new-transaction-page';
import { TransactionPage } from './transaction-page/transaction-page';

// The pages share these stores, so that the page of an Account or a transaction shows what a form has saved. The route provides it, not a page:
// a component's own providers would win over the fake that a story or test provides.
export const transactionsRoutes: Route[] = [
  {
    path: '',
    providers: [
      AccountPageStore,
      TransactionPageStore,
      TransactionsStore,
      StartingBalanceStore,
    ],
    resolve: { translations: loadTranslations(transactionsTranslations) },
    children: [
      { path: 'accounts/:accountId', component: AccountPage },
      // From the overview, where the Account is chosen in the form.
      { path: 'transactions/new', component: NewTransactionPage },
      { path: 'transactions/:transactionId', component: TransactionPage },
      {
        path: 'accounts/:accountId/transactions/new',
        component: NewTransactionPage,
      },
      {
        path: 'accounts/:accountId/transactions/:transactionId/edit',
        component: EditTransactionPage,
      },
      {
        path: 'accounts/:accountId/starting-balance/new',
        component: NewStartingBalancePage,
      },
      {
        path: 'accounts/:accountId/starting-balance/edit',
        component: EditStartingBalancePage,
      },
    ],
  },
];
