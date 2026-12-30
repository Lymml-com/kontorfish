import { DialogRef } from '@angular/cdk/dialog';
import { hasModifierKey } from '@angular/cdk/keycodes';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectDialogIds, injectOpenDialog } from '../dialog/dialog';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/**
 * How every dialog with a form looks and closes. Its content is the form, which is there only once `status` is
 * `loaded`. Until then, the dialog says what is going on. Open it with `injectOpenFormDialog`.
 */
@Component({
  selector: 'kf-form-dialog',
  template: `
    <h2 [id]="ids.title">{{ heading() }}</h2>
    <p [id]="ids.description" class="description">{{ description() }}</p>
    <ng-content />
    @if (status() !== 'loaded') {
      @if (status() === 'loading') {
        <p role="status">{{ t('loading') }}</p>
      } @else {
        <p class="error" role="alert">{{ t('formLoadFailed') }}</p>
      }
      <div class="answers">
        @if (status() !== 'loading') {
          <button type="button" (click)="retry.emit()">
            {{ t('tryAgain') }}
          </button>
        }
        <button type="button" (click)="cancel()">{{ t('cancel') }}</button>
      </div>
    }
  `,
  styleUrls: ['../dialog/dialog.scss', './form-dialog.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormDialog {
  readonly heading = input.required<string>();
  /** What the form is about, such as the title of the edited transaction. */
  readonly description = input.required<string>();
  /** Of what the form needs before it can be shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  /** A request to save is running, so the User can't close the dialog. */
  readonly saving = input(false);
  readonly retry = output();

  protected readonly t = injectTranslate(sharedTranslations);
  protected readonly ids = injectDialogIds();
  private readonly dialog = inject(DialogRef);

  constructor() {
    this.dialog.keydownEvents
      .pipe(takeUntilDestroyed())
      .subscribe((event) => this.press(event));
    this.dialog.backdropClick
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.cancel());

    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // "Try again" and "Cancel" go away once the form is there, and would take the focus with them.
    afterRenderEffect(() => {
      this.status();
      const container = host.closest<HTMLElement>('[role=dialog]');
      if (!container?.contains(document.activeElement)) container?.focus();
    });
  }

  /** Closes the dialog without saving, for Escape, a click outside and the form's own "Cancel". */
  cancel(): void {
    if (!this.saving()) this.dialog.close();
  }

  private press(event: KeyboardEvent): void {
    // A field can use Escape itself, for example to close its suggestions.
    const isForField = event.defaultPrevented || event.isComposing;
    if (event.key !== 'Escape' || isForField || hasModifierKey(event)) return;
    event.preventDefault();
    this.cancel();
  }
}

/**
 * Like `injectOpenDialog`, for a component with a `FormDialog`, which decides itself when it closes. The dialog itself
 * gets the focus, because the form may still have to load.
 */
export function injectOpenFormDialog() {
  return injectOpenDialog({ autoFocus: 'dialog', disableClose: true });
}
