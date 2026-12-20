import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** Stands in for an Account's page or form, and says why there is none to see. */
@Component({
  selector: 'kf-account-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ shared('accountNotFound') }}</h2>
      <p>{{ shared('accountMissing') }}</p>
      <a routerLink="/">{{ shared('goToAccounts') }}</a>
    } @else {
      <h2>{{ t('account') }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">{{ shared('accountLoadFailed') }}</p>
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
export class AccountUnavailable {
  /** Only `loaded` for the moment before the Account itself is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
