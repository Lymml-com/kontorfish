import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** What a page or form was about to show. */
export type UnavailableItem = 'account' | 'transaction' | 'startingBalance';

/** Stands in for a page or form, and says why there is nothing to see. */
@Component({
  selector: 'kf-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ texts().notFound }}</h2>
      <p>{{ texts().missing }}</p>
      <a routerLink="/">{{ shared('goToAccounts') }}</a>
    } @else {
      <h2>{{ texts().heading }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">{{ texts().loadFailed }}</p>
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
export class Unavailable {
  readonly item = input.required<UnavailableItem>();
  /**
   * Only `loaded` for the moment before the item itself is shown. A starting balance is also `missing` if the Account
   * has none.
   */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly t = injectTranslate(transactionsTranslations);

  // Not computed: the texts follow the active language, which isn't a signal.
  protected texts() {
    switch (this.item()) {
      case 'account':
        return {
          notFound: this.shared('accountNotFound'),
          missing: this.shared('accountMissing'),
          heading: this.shared('account'),
          loadFailed: this.shared('accountLoadFailed'),
        };
      case 'transaction':
        return {
          notFound: this.t('transactionNotFound'),
          missing: this.t('transactionMissing'),
          heading: this.t('editTransaction'),
          loadFailed: this.t('transactionLoadFailed'),
        };
      case 'startingBalance':
        return {
          notFound: this.t('startingBalanceNotFound'),
          missing: this.t('startingBalanceMissing'),
          heading: this.t('correctStartingBalance'),
          loadFailed: this.t('startingBalanceLoadFailed'),
        };
    }
  }
}
