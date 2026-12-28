import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** Stands in for the page of a payee, and says why there is nothing to see. */
@Component({
  selector: 'kf-payee-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ t('payeeNotFound') }}</h2>
      <p>{{ t('payeeMissing') }}</p>
      <a routerLink="/payees">{{ t('goToPayees') }}</a>
    } @else {
      <h2>{{ t('editPayee') }}</h2>
      @if (status() === 'failed') {
        <p class="error" role="alert">
          {{ t('payeeLoadFailed') }}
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
export class PayeeUnavailable {
  /** Only `loaded` for the moment before the form is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
