import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate } from '@kontorfish/shared/ui';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** Stands in for the form for a new recurring transaction while the User has no Account for it. */
@Component({
  selector: 'kf-recurring-no-accounts',
  imports: [RouterLink],
  template: `
    <h2>{{ t('newRecurringTransaction') }}</h2>
    <p>{{ t('noAccounts') }}</p>
    <a routerLink="/accounts/new">{{ t('createAccount') }}</a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccounts {
  protected readonly t = injectTranslate(recurringTransactionsTranslations);
}
