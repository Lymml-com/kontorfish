import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** Stands in for a recurring transaction's page or form, and says why there is nothing to see. */
@Component({
  selector: 'kf-recurring-transaction-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ t('recurringTransactionNotFound') }}</h2>
      <p>{{ t('recurringTransactionMissing') }}</p>
      <a routerLink="/recurring-transactions">{{
        t('goToRecurringTransactions')
      }}</a>
    } @else {
      <h2>{{ t('recurringTransaction') }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">
          {{ t('recurringTransactionLoadFailed') }}
        </p>
        <button type="button" (click)="retry.emit()">
          {{ shared('tryAgain') }}
        </button>
      } @else {
        <p role="status">{{ shared('loading') }}</p>
      }
    }
  `,
  styles: `
    .error {
      color: #cf222e;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionUnavailable {
  /** Only `loaded` for the moment before it is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
