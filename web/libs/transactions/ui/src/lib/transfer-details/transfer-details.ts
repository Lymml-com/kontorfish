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
  Confirmation,
  DateFormat,
  distinctMessages,
  formatDay,
  formatMoney,
  injectTranslate,
  MoneyFormat,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { OtherAccountView } from '../payee-field/payee-field';
import {
  FormAccountView,
  TransactionFormError,
} from '../transaction-form/transaction-form';
import { transactionsTranslations } from '../translations/transactions.translations';

/** One side of a transfer. */
export interface TransferView {
  account: FormAccountView;
  otherAccount: OtherAccountView;
  /** In the currency's minor unit, negative if the money goes to the other Account. */
  amount: number;
  /** A calendar day, such as `2026-12-31`. */
  date: string;
  title: string;
  description: string | null;
}

/** A transfer, which can be deleted but not edited. */
@Component({
  selector: 'kf-transfer-details',
  imports: [Confirmation, RouterLink],
  templateUrl: './transfer-details.html',
  styleUrl: './transfer-details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferDetails {
  readonly transfer = input.required<TransferView>();
  readonly errors = input<readonly TransactionFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly saving = input(false);
  /** The page that the User came from. */
  readonly returnTo = input.required<string>();
  /** The User has confirmed it. */
  readonly deleted = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  private readonly shared = injectTranslate(sharedTranslations);

  protected readonly from = computed((): OtherAccountView => {
    const { amount, account, otherAccount } = this.transfer();
    return amount < 0 ? account : otherAccount;
  });
  protected readonly to = computed((): OtherAccountView => {
    const { amount, account, otherAccount } = this.transfer();
    return amount < 0 ? otherAccount : account;
  });
  /** Without a sign, because it depends on the side. */
  protected readonly amount = computed(() => {
    const { amount, account } = this.transfer();
    return formatMoney(
      { amount: Math.abs(amount), currency: account.currency },
      this.format(),
    );
  });
  protected readonly date = computed(() =>
    formatDay(this.transfer().date, this.dateFormat()),
  );
  protected readonly messages = computed(() =>
    distinctMessages(this.errors(), ({ reason }) =>
      // Nothing is entered here, so the API can only reject the request as such.
      reason === 'invalidInput' || reason === 'beforeStart'
        ? this.shared('inputRejected')
        : this.t(`error.${reason}`),
    ),
  );

  protected readonly confirmsDeletion = signal(false);
  // Until the app runs in the browser, the button would do nothing.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected answerDeletion(confirmed: boolean): void {
    this.confirmsDeletion.set(false);
    if (confirmed) this.deleted.emit();
  }
}
