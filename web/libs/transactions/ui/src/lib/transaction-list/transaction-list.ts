import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DateFormat,
  formatDay,
  formatMoney,
  injectTranslate,
  MoneyFormat,
  OtherAccount,
  OtherAccountView,
  PayeeView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

export interface TransactionView {
  id: string;
  /** Only the opening transaction has no title. */
  type: 'opening' | 'ordinary';
  /** A calendar day, such as `2026-12-31`. */
  date: string;
  /** In the currency's minor unit, negative for an expense. */
  amount: number;
  title: string | null;
  /** Shown as unknown if an expense or income has none. */
  payee: PayeeView | null;
  /** If it is one side of a transfer, where the money goes to or, if the amount is positive, comes from. */
  otherAccount: OtherAccountView | null;
  /** The recurring transaction that created it or the other side of its transfer, if any. */
  recurringTransactionId: string | null;
}

/**
 * Transactions of one Account, in the order given. Each leads to its details, the opening one to its form, and to its
 * payee's page. Those of a recurring one
 * are marked.
 */
@Component({
  selector: 'kf-transaction-list',
  imports: [OtherAccount, RouterLink],
  templateUrl: './transaction-list.html',
  styleUrl: './transaction-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionList {
  readonly transactions = input.required<readonly TransactionView[]>();
  readonly accountId = input.required<string>();
  /** ISO 4217 code of the Account's currency. */
  readonly currency = input.required<string>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  /** The ID of the heading that names the table. */
  readonly labelledBy = input.required<string>();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected day({ date }: TransactionView): string {
    return formatDay(date, this.dateFormat());
  }

  protected amount({ amount }: TransactionView): string {
    return formatMoney({ amount, currency: this.currency() }, this.format());
  }
}
