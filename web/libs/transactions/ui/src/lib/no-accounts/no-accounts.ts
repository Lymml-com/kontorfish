import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** Stands in for the form for a new transaction while the User has no Account to record it in. */
@Component({
  selector: 'kf-no-accounts',
  imports: [RouterLink],
  template: `
    <h2>{{ t('newTransaction') }}</h2>
    <p>{{ t('noAccounts') }}</p>
    <a routerLink="/accounts/new">{{ t('createAccount') }}</a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccounts {
  protected readonly t = injectTranslate(transactionsTranslations);
}
