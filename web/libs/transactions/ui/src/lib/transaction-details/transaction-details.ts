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
  injectTranslate,
  MoneyFormat,
  OtherAccountView,
  PayeeView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** An expense, income or the side of a transfer that was opened. */
export interface TransactionDetailsView {
  id: string;
  account: { id: string; name: string; currency: string };
  /** In the minor unit of the Account's currency, negative for an expense. */
  amount: number;
  /** A calendar day, such as `2026-12-31`. */
  date: string;
  title: string;
  /** Shown as unknown if an expense or income has none. */
  payee: PayeeView | null;
  /** If it is one side of a transfer, where the money goes to or, if the amount is positive, comes from. */
  otherAccount: OtherAccountView | null;
  /** The transaction in `otherAccount`, whose date and title can differ. */
  otherSide: { id: string; date: string; title: string } | null;
  description: string | null;
  /** What created it or the other side of its transfer, if any. */
  recurringTransaction: { id: string; title: string } | null;
}

/** Everything about a transaction, with a button to edit and one to delete it. */
@Component({
  selector: 'kf-transaction-details',
  imports: [RouterLink],
  templateUrl: './transaction-details.html',
  styleUrl: '../../../../../shared/ui/src/lib/details/details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionDetails<
  View extends TransactionDetailsView = TransactionDetailsView,
> {
  readonly transaction = input.required<View>();
  /** A transaction after this day is marked as upcoming. `null` if it isn't known. */
  readonly today = input.required<string | null>();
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

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly confirm = injectConfirm();

  protected readonly amount = computed(() => {
    const { amount, account } = this.transaction();
    return formatMoney({ amount, currency: account.currency }, this.format());
  });
  protected readonly day = computed(() =>
    formatDay(this.transaction().date, this.dateFormat()),
  );
  protected readonly otherDay = computed(() => {
    const other = this.transaction().otherSide;
    return other && formatDay(other.date, this.dateFormat());
  });
  protected readonly isUpcoming = computed(() => {
    const today = this.today();
    return today !== null && this.transaction().date > today;
  });

  // Until the app runs in the browser, the server-rendered buttons do nothing.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected askToEdit(): void {
    if (!this.busy()) this.edit.emit();
  }

  protected async askToDelete(): Promise<void> {
    if (this.busy()) return;
    const asked = this.transaction();
    const confirmed = await this.confirm({
      question: this.t('deleteQuestion', { title: asked.title }),
      explanation: [this.deletionExplanation()],
      confirmLabel: this.t('delete'),
    });
    if (confirmed) this.deleted.emit(asked);
  }

  private deletionExplanation(): string {
    const { account, otherAccount, amount } = this.transaction();
    if (!otherAccount) return this.t('deleteExplanation');
    const [from, to] =
      amount < 0 ? [account, otherAccount] : [otherAccount, account];
    return this.t('deleteTransferExplanation', {
      from: from.name,
      to: to.name,
    });
  }
}
