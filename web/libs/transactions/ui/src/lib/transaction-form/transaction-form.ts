import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  askWhile,
  ConfirmationQuestion,
  DateFormat,
  decimalPlaces,
  distinctMessages,
  exampleAmount,
  formatDay,
  formatMoney,
  formatUnsigned,
  injectConfirm,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  isUnknownPayee,
  MoneyFormat,
  OtherAccountView,
  ParsedUnsigned,
  parseUnsigned,
  PayeeField,
  PayeeValue,
  PayeeView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** An Account that the transaction can belong to. */
export interface FormAccountView {
  id: string;
  name: string;
  currency: string;
}

export interface TransactionFormValue extends PayeeValue {
  accountId: string;
  /** In the currency's minor unit, negative for an expense. `null` if it is missing or can't be read. */
  amount: number | null;
  /** A calendar day, such as `2026-12-31`. */
  date: string | null;
  title: string;
  description: string;
  /** The User has accepted that it is dated before the starting balance. */
  acceptBeforeStart?: boolean;
  /** The User has accepted that the other side of the transfer is deleted. */
  acceptOtherSideDeletion?: boolean;
}

/** What was saved of a transaction, as in `TransactionFormValue`. */
export interface EditedTransactionView {
  amount: number;
  date: string;
  title: string;
  payee: PayeeView | null;
  /** The other side's Account if it is one side of a transfer. */
  otherAccount?: OtherAccountView | null;
  description: string | null;
}

/** The recurring transaction that created the edited one or the other side of its transfer. */
export interface TransactionOriginView {
  id: string;
  title: string;
}

/** Why the transaction wasn't saved or deleted. */
export type TransactionFormError =
  | { reason: 'notSaved' | 'maybeSaved' | 'missing' }
  | { reason: 'notDeleted' | 'maybeDeleted' }
  /** It has changed since it was opened, so it was neither saved nor deleted. */
  | { reason: 'outdated' }
  /** It is dated before the starting balance. `start` is that day, such as `2026-12-01`. */
  | BeforeStartView
  | DeletesOtherSideView
  | ({ reason: 'invalidInput' } & InputErrorView);

export interface BeforeStartView {
  reason: 'beforeStart';
  start: string;
  /** The name of the Account that starts then, if it is a transfer. Otherwise, it is the transaction's own. */
  account?: string;
}

/** Without the Account of its other side, it is no longer a transfer, so that side is deleted. */
export interface DeletesOtherSideView {
  reason: 'deletesOtherSide';
  /** The name of the Account that it is in. */
  account: string;
}

/** What the User has to accept before it is saved. */
type WarningView = BeforeStartView | DeletesOtherSideView;

/** What the fields hold, except the one for the payee. */
interface Entered {
  isExpense: boolean;
  amount: string;
  date: string;
  title: string;
  description: string;
}

/** Why the amount can't be read. */
type AmountError = Extract<ParsedUnsigned, { error: string }>['error'];

/**
 * The form for a new transaction or, if there is a `transaction`, for editing and deleting it. For a transfer, that is the
 * side that was opened.
 */
@Component({
  selector: 'kf-transaction-form',
  imports: [PayeeField, RouterLink],
  templateUrl: './transaction-form.html',
  styleUrl: './transaction-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionForm {
  /** To choose from, in this order. At least one. */
  readonly accounts = input.required<readonly FormAccountView[]>();
  /** The Account chosen at first, such as the transaction's own. Without it, or if it isn't among them, the first. */
  readonly accountId = input<string>();
  /** The payees to suggest, most recently used first, or `null` if they aren't loaded. */
  readonly payees = input<readonly PayeeView[] | null>(null);
  readonly transaction = input<EditedTransactionView>();
  /** What created the `transaction`, unless a User entered it. */
  readonly recurringTransaction = input<TransactionOriginView | null>(null);
  /** What the date of a new transaction starts as. If it changes, it never replaces a date that was entered. */
  readonly today = input<string | null>(null);
  readonly errors = input<readonly TransactionFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly saving = input(false);
  /** The page that cancelling leads to. */
  readonly returnTo = input.required<string>();
  readonly submitted = output<TransactionFormValue>();
  /** The User has confirmed it. */
  readonly deleted = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly confirm = injectConfirm();
  private readonly inputErrorMessage = injectInputErrorMessage(
    transactionsTranslations,
  );

  protected readonly initialAccount = computed((): FormAccountView => {
    const accounts = this.accounts();
    return accounts.find(({ id }) => id === this.accountId()) ?? accounts[0];
  });
  /** The amount is read in its currency. */
  private readonly chosenId = linkedSignal(() => this.initialAccount().id);
  protected readonly account = computed(
    (): FormAccountView =>
      this.accounts().find(({ id }) => id === this.chosenId()) ??
      this.initialAccount(),
  );

  /** The other side of the `transaction` if it is a transfer, and the names of the Accounts that the saved money goes from and to. */
  protected readonly transfer = computed(() => {
    const { otherAccount, amount } = this.transaction() ?? {};
    if (!otherAccount || amount === undefined) return null;
    const own = this.initialAccount().name;
    const [from, to] =
      amount < 0 ? [own, otherAccount.name] : [otherAccount.name, own];
    return { otherAccount, from, to };
  });

  /** To type or pick instead of a payee. */
  protected readonly otherAccounts = computed((): OtherAccountView[] => {
    const own = this.account();
    return this.accounts().filter(
      ({ id, currency }) => id !== own.id && currency === own.currency,
    );
  });

  protected readonly example = computed(() =>
    exampleAmount(this.account().currency, this.format().numbers),
  );

  /** What the fields start with. */
  protected readonly initial = computed((): Entered => {
    const transaction = this.transaction();
    if (!transaction) {
      return {
        isExpense: true,
        amount: '',
        date: this.today() ?? '',
        title: '',
        description: '',
      };
    }
    const { amount, date, title, description } = transaction;
    // Not the chosen one, which would turn what was entered into another text.
    const { currency } = this.initialAccount();
    return {
      isExpense: amount < 0,
      amount: formatUnsigned({ amount, currency }, this.format().numbers),
      date,
      title,
      description: description ?? '',
    };
  });

  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() =>
    distinctMessages(
      this.errors()
        .filter((error) => !isWarning(error))
        .filter((error) => !isUnknownPayee(error)),
      (error) => this.message(error),
    ),
  );
  /** Shown at its field, because the User only has to look there. */
  protected readonly payeeError = computed(() =>
    this.errors().some(isUnknownPayee)
      ? this.inputErrorMessage({ code: 'payee.unknown' })
      : null,
  );

  private readonly lastSubmitted = signal<TransactionFormValue | undefined>(
    undefined,
  );
  /** What the User has accepted about it so far. */
  private accepted: Pick<
    TransactionFormValue,
    'acceptBeforeStart' | 'acceptOtherSideDeletion'
  > = {};
  /** The warnings about what was submitted last, until the User answers them. */
  private readonly warnings = linkedSignal({
    source: () => ({ errors: this.errors(), submitted: this.lastSubmitted() }),
    computation: ({ errors, submitted }): WarningView[] =>
      submitted ? errors.filter(isWarning) : [],
  });
  /** One for all of them. */
  private readonly warningQuestion = computed(
    (): ConfirmationQuestion | undefined => {
      const warnings = this.warnings();
      if (warnings.length === 0) return undefined;
      const deletion = warnings.find(isOtherSideDeletion);
      return {
        question: deletion
          ? this.t('deletesOtherSideQuestion', { account: deletion.account })
          : this.t('beforeStartQuestion'),
        explanation: warnings.map((warning) => this.explanation(warning)),
        confirmLabel: this.t(deletion ? 'saveAndDelete' : 'saveAnyway'),
        cancelLabel: this.t('goBack'),
      };
    },
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  private readonly accountSelect =
    viewChild.required<ElementRef<HTMLSelectElement>>('accountChoice');

  constructor() {
    afterNextRender(() => {
      // The User may have chosen another Account before the app ran in the browser.
      this.chosenId.set(this.accountSelect().nativeElement.value);
      this.interactive.set(true);
    });
    askWhile(this.warningQuestion, this.confirm, (saveAnyway) =>
      this.answerWarning(saveAnyway),
    );
  }

  protected choose(accountId: string): void {
    this.chosenId.set(accountId);
  }

  /**
   * Also emits an amount that can't be read, as `null`: the API then rejects it as missing, together with everything
   * else that is wrong, and `message` says what is wrong with the amount.
   */
  protected submit({
    isExpense,
    amount,
    date,
    ...others
  }: Entered & PayeeValue): void {
    if (this.saving()) return;
    const parsed = parseUnsigned(
      amount,
      this.account().currency,
      this.format().numbers,
    );
    this.amountError.set('error' in parsed ? parsed.error : null);
    const entered = 'error' in parsed ? null : parsed.amount;
    const value: TransactionFormValue = {
      accountId: this.account().id,
      amount: entered !== null && isExpense ? -entered : entered,
      date: date || null,
      ...others,
    };
    this.accepted = {};
    this.lastSubmitted.set(value);
    this.submitted.emit(value);
  }

  /** "Go back" leaves everything as it was entered. */
  private answerWarning(saveAnyway: boolean): void {
    const warnings = this.warnings();
    this.warnings.set([]);
    const value = this.lastSubmitted();
    if (!saveAnyway || !value) return;
    if (warnings.some(isBeforeStart)) this.accepted.acceptBeforeStart = true;
    if (warnings.some(isOtherSideDeletion)) {
      this.accepted.acceptOtherSideDeletion = true;
    }
    this.submitted.emit({ ...value, ...this.accepted });
  }

  private explanation(warning: WarningView): string {
    if (isOtherSideDeletion(warning)) {
      return this.t('deletesOtherSideExplanation', {
        account: warning.account,
      });
    }
    const { start, account } = warning;
    const day = formatDay(start, this.dateFormat());
    return account === undefined
      ? this.t('beforeStartExplanation', { start: day })
      : this.t('beforeStartOf', { account, start: day });
  }

  protected async askToDelete(): Promise<void> {
    if (this.saving()) return;
    const transfer = this.transfer();
    const confirmed = await this.confirm({
      question: this.t('deleteQuestion', { title: this.initial().title }),
      explanation: [
        transfer
          ? this.t('deleteTransferExplanation', {
              from: transfer.from,
              to: transfer.to,
            })
          : this.t('deleteExplanation'),
      ],
      confirmLabel: this.t('delete'),
    });
    if (confirmed) this.deleted.emit();
  }

  private message(error: Exclude<TransactionFormError, WarningView>): string {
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

export function isBeforeStart<E extends { reason: string }>(
  error: E,
): error is Extract<E, BeforeStartView> {
  return error.reason === 'beforeStart';
}

function isOtherSideDeletion(error: {
  reason: string;
}): error is DeletesOtherSideView {
  return error.reason === 'deletesOtherSide';
}

function isWarning(error: TransactionFormError): error is WarningView {
  return isBeforeStart(error) || isOtherSideDeletion(error);
}
