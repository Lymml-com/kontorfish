import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { firstValueFrom, tap } from 'rxjs';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** Which transactions a change to a recurring transaction applies to: those still to come, or the existing ones too. */
export type ApplyToChoice = 'future' | 'all';

export interface ApplyToQuestion {
  /** How many existing transactions the change could apply to. */
  transactionCount: number;
  /** Whether an Account as the other side is added, replaced or removed, which only ever applies to future transactions. */
  changesOtherAccount: boolean;
}

const titleId = 'apply-to-title';
const descriptionId = 'apply-to-description';

/** Asks which transactions a change applies to. Open it with `injectAskApplyTo`. */
@Component({
  selector: 'kf-apply-to-dialog',
  template: `
    <h2 [id]="titleId">{{ t('applyTo.title') }}</h2>
    <div [id]="descriptionId">
      <p>
        {{
          t(count === 1 ? 'applyTo.existing.one' : 'applyTo.existing.many', {
            count,
          })
        }}
      </p>
      <p>{{ t('applyTo.warning') }}</p>
      @if (question.changesOtherAccount) {
        <p>{{ t('applyTo.otherAccount') }}</p>
      }
    </div>
    <div class="actions">
      <button type="button" (click)="dialog.close('future')">
        {{ t('applyTo.future') }}
      </button>
      <button type="button" (click)="dialog.close('all')">
        {{ t('applyTo.all') }}
      </button>
      <button type="button" (click)="dialog.close()">
        {{ shared('cancel') }}
      </button>
    </div>
  `,
  styleUrl: './apply-to-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyToDialog {
  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly dialog =
    inject<DialogRef<ApplyToChoice, ApplyToDialog>>(DialogRef);
  protected readonly question = inject<ApplyToQuestion>(DIALOG_DATA);
  protected readonly count = this.question.transactionCount;
  protected readonly titleId = titleId;
  protected readonly descriptionId = descriptionId;
}

/**
 * Returns a function that asks the User and resolves to their choice, or to `undefined` if they close the dialog.
 * `focusAfterwards` puts the focus where it belongs then. The dialog can't return it itself: the browser takes it from a
 * button that is disabled while it saves.
 */
export function injectAskApplyTo(): (
  question: ApplyToQuestion,
  focusAfterwards: () => void,
) => Promise<ApplyToChoice | undefined> {
  const dialog = inject(Dialog);
  return (question, focusAfterwards) =>
    firstValueFrom(
      dialog
        .open<ApplyToChoice, ApplyToQuestion, ApplyToDialog>(ApplyToDialog, {
          data: question,
          ariaLabelledBy: titleId,
          ariaDescribedBy: descriptionId,
          ariaModal: true,
          restoreFocus: false,
          closeOnNavigation: 'url-change',
        })
        .closed.pipe(tap(focusAfterwards)),
    );
}
