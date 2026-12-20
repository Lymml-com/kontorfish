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
  decimalPlaces,
  distinctMessages,
  exampleAmount,
  formatDay,
  formatMoney,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  MoneyFormat,
  ParsedMoney,
  parseMoney,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

export interface FormAccountView {
  name: string;
  currency: string;
}

export interface TransactionFormValue {
  /** In the currency's minor unit, negative for an expense. `null` if it is missing or can't be read. */
  amount: number | null;
  /** A calendar day, such as `2026-12-31`. */
  date: string | null;
  title: string;
  payee: string;
  description: string;
}

/** Why the transaction wasn't saved. */
export type TransactionFormError =
  | { reason: 'notSaved' | 'maybeSaved' }
  | ({ reason: 'invalidInput' } & InputErrorView);

interface Entered {
  isExpense: boolean;
  amount: string;
  date: string;
  title: string;
  payee: string;
  description: string;
}

/** Why the amount can't be read. */
type AmountError =
  | Extract<ParsedMoney, { error: string }>['error']
  | 'negative';

/** The form for a new transaction. */
@Component({
  selector: 'kf-transaction-form',
  imports: [RouterLink],
  templateUrl: './transaction-form.html',
  styleUrl: './transaction-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionForm {
  readonly account = input.required<FormAccountView>();
  /** What the date starts as, once it is known. It never replaces a date that was entered. */
  readonly today = input<string | null>(null);
  readonly errors = input<readonly TransactionFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly saving = input(false);
  /** The page that cancelling leads to. */
  readonly returnTo = input.required<string>();
  readonly submitted = output<TransactionFormValue>();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage = injectInputErrorMessage(
    transactionsTranslations,
  );

  protected readonly example = computed(() =>
    exampleAmount(this.account().currency, this.format().numbers),
  );

  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() =>
    distinctMessages(this.errors(), (error) => this.message(error)),
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  /**
   * Also emits an amount that can't be read, as `null`: the API then rejects it as missing, together with everything
   * else that is wrong, and `message` says what is wrong with the amount.
   */
  protected submit({ isExpense, amount, date, ...texts }: Entered): void {
    const parsed = this.parse(amount);
    this.amountError.set('error' in parsed ? parsed.error : null);
    const entered = 'error' in parsed ? null : parsed.amount;
    this.submitted.emit({
      amount: entered !== null && isExpense ? -entered : entered,
      date: date || null,
      ...texts,
    });
  }

  private parse(text: string): ParsedMoney | { error: 'negative' } {
    const { currency } = this.account();
    const parsed = parseMoney(text, currency, this.format().numbers);
    const isNegative =
      'amount' in parsed && parsed.amount !== null && parsed.amount < 0;
    return isNegative ? { error: 'negative' } : parsed;
  }

  private message(error: TransactionFormError): string {
    if (error.reason !== 'invalidInput') return this.t(`error.${error.reason}`);

    const amountError = this.amountError();
    if (error.code === 'amount.missing' && amountError) {
      return this.amountMessage(amountError);
    }
    return this.inputErrorMessage({
      code: error.code,
      params: this.shownParams(error),
    });
  }

  /** The values for a message, with amounts and days in the User's formats. */
  private shownParams({ code, params = {} }: InputErrorView) {
    const { min, max } = params;
    const dateFormat = this.dateFormat();
    switch (code) {
      case 'amount.tooLarge':
        return {
          max: formatMoney(
            { amount: Number(max), currency: this.account().currency },
            this.format(),
          ),
        };
      case 'date.tooEarly':
        return { min: formatDay(String(min), dateFormat) };
      case 'date.tooLate':
        return { max: formatDay(String(max), dateFormat) };
      default:
        return params;
    }
  }

  private amountMessage(error: AmountError): string {
    const places = decimalPlaces(this.account().currency);
    const example = this.example();
    return error === 'tooManyDecimals' && places === 0
      ? this.t('amountError.noDecimals', { example })
      : this.t(`amountError.${error}`, { places, example });
  }
}
