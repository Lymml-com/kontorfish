import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/**
 * Asks before something is done, with an explanation as its content. It opens as soon as it is rendered, so render it
 * only while the question is open.
 */
@Component({
  selector: 'kf-confirmation',
  template: `
    <dialog
      #dialog
      aria-labelledby="confirmation-question"
      aria-describedby="confirmation-explanation"
      (close)="answer(dialog.returnValue)"
    >
      <h2 id="confirmation-question">{{ question() }}</h2>
      <div id="confirmation-explanation"><ng-content /></div>
      <div class="buttons">
        <!-- First, because the dialog gives it the focus. -->
        <button type="button" (click)="dialog.close()">
          {{ cancelLabel() ?? shared('cancel') }}
        </button>
        <button type="button" (click)="dialog.close(confirmed)">
          {{ confirmLabel() }}
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      max-width: 24rem;
      overflow-wrap: anywhere;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Confirmation {
  readonly question = input.required<string>();
  readonly confirmLabel = input.required<string>();
  /** "Cancel" if left out. */
  readonly cancelLabel = input<string>();
  /** Whether the User confirmed. Closing the dialog with the keyboard is a no. */
  readonly answered = output<boolean>();

  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly confirmed = 'confirmed';
  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  protected answer(returnValue: string): void {
    this.answered.emit(returnValue === this.confirmed);
  }
}
