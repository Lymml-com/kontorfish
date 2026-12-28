import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { Confirmation, injectTranslate } from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** The payee that disappears, and how much names it. */
export interface MergedPayeeView {
  name: string;
  transactionCount: number;
  recurringTransactionCount: number;
}

/** Asks before a payee is merged into another one. Render it only while the question is open, like `Confirmation`. */
@Component({
  selector: 'kf-merge-confirmation',
  imports: [Confirmation],
  template: `
    <kf-confirmation
      [question]="t('mergeQuestion', names())"
      [confirmLabel]="t('merge')"
      (answered)="answered.emit($event)"
    >
      <p>{{ t('mergeExplanation', names()) }}</p>
      <ul>
        @if (payee().transactionCount; as count) {
          <li>
            {{
              t(
                count === 1 ? 'transactionCount.one' : 'transactionCount.many',
                {
                  count,
                }
              )
            }}
          </li>
        }
        @if (payee().recurringTransactionCount; as count) {
          <li>
            {{
              t(
                count === 1
                  ? 'recurringTransactionCount.one'
                  : 'recurringTransactionCount.many',
                { count }
              )
            }}
          </li>
        }
      </ul>
      <p>{{ t('mergeFinal') }}</p>
    </kf-confirmation>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MergeConfirmation {
  readonly payee = input.required<MergedPayeeView>();
  /** The name of the payee that stays. */
  readonly kept = input.required<string>();
  /** Whether the User confirmed. */
  readonly answered = output<boolean>();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly names = computed(() => ({
    name: this.payee().name,
    kept: this.kept(),
  }));
}
