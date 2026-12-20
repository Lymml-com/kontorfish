import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** Stands in for a transaction's form, and says why there is none to see. */
@Component({
  selector: 'kf-transaction-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ t('transactionNotFound') }}</h2>
      <p>{{ t('transactionMissing') }}</p>
      <a routerLink="/">{{ shared('goToAccounts') }}</a>
    } @else {
      <h2>{{ t('editTransaction') }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">{{ t('transactionLoadFailed') }}</p>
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
export class TransactionUnavailable {
  /** Only `loaded` for the moment before the transaction itself is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
