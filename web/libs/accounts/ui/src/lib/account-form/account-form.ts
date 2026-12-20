import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { accountTypes, AccountTypeView } from '../account-types';
import { decimalPlaces, ParsedMoney, parseMoney } from '../money';
import { accountsTranslations } from '../translations/accounts.translations';

export interface EditedAccountView {
  name: string;
  type: AccountTypeView;
  currency: string;
}

export interface AccountFormValue extends EditedAccountView {
  /** In the currency's minor unit, or `null` if none was entered. Only a new Account can have one. */
  startingBalance: number | null;
}

/** Why the Account wasn't saved. The API explains some reasons itself, in English. */
export type AccountFormError =
  | { reason: 'notSaved' | 'maybeSaved' }
  | { reason: 'explained'; explanation: string };

/** Why the starting balance can't be read, and how many decimal places its currency has. */
interface AmountError {
  reason: Extract<ParsedMoney, { error: string }>['error'];
  places: number;
}

/** The form for a new Account, or for editing the one it is given. */
@Component({
  selector: 'kf-account-form',
  imports: [RouterLink],
  templateUrl: './account-form.html',
  styleUrl: './account-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountForm {
  /** The Account to edit. Its currency is shown but can't be changed. */
  readonly account = input<EditedAccountView>();
  readonly errors = input<readonly AccountFormError[]>([]);
  /** The browser's language, which decides how an ambiguous amount is read. */
  readonly language = input('en');
  readonly saving = input(false);
  readonly submitted = output<AccountFormValue>();

  protected readonly t = injectTranslate(accountsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected readonly types = accountTypes;
  protected readonly currencies = ['EUR'];

  // Missing when editing.
  private readonly startingBalance =
    viewChild<ElementRef<HTMLInputElement>>('startingBalance');
  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() => {
    const amountError = this.amountError();
    return amountError
      ? [this.amountMessage(amountError)]
      : this.errors().map((error) => this.message(error));
  });

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(name: string, type: string, currency: string): void {
    const startingBalance = this.startingBalance()?.nativeElement.value ?? '';
    const parsed = parseMoney(startingBalance, currency, this.language());
    if ('error' in parsed) {
      this.amountError.set({
        reason: parsed.error,
        places: decimalPlaces(currency),
      });
      return;
    }

    this.amountError.set(null);
    this.submitted.emit({
      name,
      type: type as AccountTypeView,
      currency,
      startingBalance: parsed.amount,
    });
  }

  private message(error: AccountFormError): string {
    return error.reason === 'explained'
      ? error.explanation
      : this.t(`error.${error.reason}`);
  }

  private amountMessage({ reason, places }: AmountError): string {
    return reason === 'tooManyDecimals' && places === 0
      ? this.t('amountError.noDecimals')
      : this.t(`amountError.${reason}`, { places });
  }
}
