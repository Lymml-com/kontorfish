import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** Stands in for a payee's page or the one for editing it, and says why there is nothing to see. */
@Component({
  selector: 'kf-payee-unavailable',
  imports: [RouterLink],
  template: `
    @if (status() === 'missing') {
      <h2>{{ t('payeeNotFound') }}</h2>
      <p>{{ t('payeeMissing') }}</p>
      <a routerLink="/payees" queryParamsHandling="preserve">{{
        t('goToPayees')
      }}</a>
    } @else {
      <h2>{{ page() === 'edit' ? t('editPayee') : shared('payee') }}</h2>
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
  readonly page = input.required<'payee' | 'edit'>();
  /** Only `loaded` for the moment before the page is shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
