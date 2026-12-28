import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/** Whether a section of a list of transactions has more to load: `none` once everything is shown. */
export type MoreView = 'none' | 'available' | 'loading' | 'failed';

/** Below a section of a list of transactions that is shown in parts: asks for the next one. */
@Component({
  selector: 'kf-show-more',
  template: `
    @switch (status()) {
      @case ('available') {
        <button type="button" (click)="requested.emit()">
          {{ shared('showMore') }}
        </button>
      }
      @case ('loading') {
        <p role="status">{{ shared('loading') }}</p>
      }
      @case ('failed') {
        <p class="error" role="alert">
          {{ shared('moreTransactionsNotLoaded') }}
        </p>
        <button type="button" (click)="requested.emit()">
          {{ shared('tryAgain') }}
        </button>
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
export class ShowMore {
  readonly status = input.required<MoreView>();
  /** Also after loading it failed. */
  readonly requested = output();

  protected readonly shared = injectTranslate(sharedTranslations);
}
