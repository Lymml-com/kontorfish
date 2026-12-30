import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DateFormat,
  formatDay,
  formatMoney,
  injectConfirm,
  injectFormatInterval,
  injectTranslate,
  IntervalUnit,
  MoneyFormat,
  OtherAccountView,
  PayeeView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

export interface RecurringTransactionDetailsView {
  id: string;
  account: { id: string; name: string; currency: string };
  /** In the minor unit of the Account's currency, negative for an expense. */
  amount: number;
  title: string;
  /** Shown as unknown if an expense or income has none. */
  payee: PayeeView | null;
  /** If it creates transfers, where the money goes to or, if the amount is positive, comes from. */
  otherAccount: OtherAccountView | null;
  description: string | null;
  intervalCount: number;
  intervalUnit: IntervalUnit;
  /** A calendar day, such as `2026-12-31`. If it is after the end date, the recurring transaction has ended. */
  nextDate: string;
  endDate: string | null;
}

/** Everything about a recurring transaction, with a button to edit and one to delete it. */
@Component({
  selector: 'kf-recurring-transaction-details',
  imports: [RouterLink],
  templateUrl: './recurring-transaction-details.html',
  styleUrl: '../../../../../shared/ui/src/lib/details/details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionDetails<
  View extends RecurringTransactionDetailsView =
    RecurringTransactionDetailsView,
> {
  readonly recurringTransaction = input.required<View>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  /** Why it wasn't deleted. `outdated`: it had changed, and this is its current state. */
  readonly error = input<'notDeleted' | 'maybeDeleted' | 'outdated' | null>(
    null,
  );
  /** It can't be edited or deleted at the moment, because a request is running. */
  readonly busy = input(false);
  /** The User wants to edit it. */
  readonly edit = output();
  /** The User has confirmed it, for the state that they were asked about. */
  readonly deleted = output<View>();

  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly interval = injectFormatInterval();
  private readonly confirm = injectConfirm();

  protected readonly amount = computed(() => {
    const { amount, account } = this.recurringTransaction();
    return formatMoney({ amount, currency: account.currency }, this.format());
  });
  protected readonly isEnded = computed(() => {
    const { nextDate, endDate } = this.recurringTransaction();
    return endDate !== null && nextDate > endDate;
  });

  // Until the app runs in the browser, the server-rendered buttons do nothing.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected day(day: string): string {
    return formatDay(day, this.dateFormat());
  }

  protected askToEdit(): void {
    if (!this.busy()) this.edit.emit();
  }

  protected async askToDelete(): Promise<void> {
    if (this.busy()) return;
    const asked = this.recurringTransaction();
    const confirmed = await this.confirm({
      question: this.t('deleteQuestion', { title: asked.title }),
      explanation: [this.t('deleteExplanation')],
      confirmLabel: this.t('delete'),
    });
    if (confirmed) this.deleted.emit(asked);
  }
}
