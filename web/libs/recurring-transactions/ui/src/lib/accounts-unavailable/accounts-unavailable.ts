import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** Stands in for the form for a new recurring transaction until its Accounts are loaded, or if they can't be. */
@Component({
  selector: 'kf-recurring-accounts-unavailable',
  template: `
    <h2>{{ t('newRecurringTransaction') }}</h2>
    @if (failed()) {
      <p class="error" role="alert">{{ t('accountsLoadFailed') }}</p>
      <button type="button" (click)="retry.emit()">
        {{ shared('tryAgain') }}
      </button>
    } @else {
      <p role="status">{{ shared('loading') }}</p>
    }
  `,
  styles: `
    .error {
      color: #cf222e;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountsUnavailable {
  readonly failed = input.required<boolean>();
  readonly retry = output();

  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
