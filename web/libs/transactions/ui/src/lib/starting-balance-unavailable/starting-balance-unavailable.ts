import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** Stands in for the form of a starting balance, and says why there is none to correct. */
@Component({
  selector: 'kf-starting-balance-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ t('startingBalanceNotFound') }}</h2>
      <p>{{ t('startingBalanceMissing') }}</p>
      <a routerLink="/">{{ shared('goToAccounts') }}</a>
    } @else {
      <h2>{{ t('correctStartingBalance') }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">{{ t('startingBalanceLoadFailed') }}</p>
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
export class StartingBalanceUnavailable {
  /** `missing` also if the Account has none. Only `loaded` for the moment before the form is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
