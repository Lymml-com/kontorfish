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
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

export interface StartingBalanceDetailsView {
  account: { id: string; name: string; currency: string };
  /** In the minor unit of the Account's currency, negative for debt. */
  amount: number;
  /** A calendar day, such as `2026-12-31`. */
  date: string;
}

/** Everything about an Account's starting balance, with a button to correct and one to delete it. */
@Component({
  selector: 'kf-starting-balance-details',
  imports: [RouterLink],
  templateUrl: './starting-balance-details.html',
  styleUrl: '../../../../../shared/ui/src/lib/details/details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartingBalanceDetails<
  View extends StartingBalanceDetailsView = StartingBalanceDetailsView,
> {
  readonly startingBalance = input.required<View>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  /** Why it wasn't deleted. `outdated`: it had changed, and this is its current state. */
  readonly error = input<'notDeleted' | 'maybeDeleted' | 'outdated' | null>(
    null,
  );
  /** It can't be corrected or deleted at the moment, because a request is running. */
  readonly busy = input(false);
  /** The User wants to correct it. */
  readonly edit = output();
  /** The User has confirmed it, for the state that they were asked about. */
  readonly deleted = output<View>();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly confirm = injectConfirm();

  protected readonly amount = computed(() => {
    const { amount, account } = this.startingBalance();
    return formatMoney({ amount, currency: account.currency }, this.format());
  });
  protected readonly day = computed(() =>
    formatDay(this.startingBalance().date, this.dateFormat()),
  );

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
    const asked = this.startingBalance();
    const confirmed = await this.confirm({
      question: this.t('deleteStartingBalanceQuestion'),
      explanation: [this.t('deleteStartingBalanceExplanation')],
      confirmLabel: this.t('delete'),
    });
    if (confirmed) this.deleted.emit(asked);
  }
}
