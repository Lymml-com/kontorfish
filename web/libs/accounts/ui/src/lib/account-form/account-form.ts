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
import { accountTypeLabels, AccountTypeView } from '../account-types';
import { decimalPlaces, parseMoney } from '../money';

export interface EditedAccountView {
  name: string;
  type: AccountTypeView;
  currency: string;
}

export interface AccountFormValue extends EditedAccountView {
  /** In the currency's minor unit, or `null` if none was entered. Only a new Account can have one. */
  startingBalance: number | null;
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
  readonly errors = input<readonly string[]>([]);
  /** The browser's language, which decides how an ambiguous amount is read. */
  readonly language = input('en');
  readonly saving = input(false);
  readonly submitted = output<AccountFormValue>();

  protected readonly types = Object.entries(accountTypeLabels).map(
    ([value, label]) => ({ value, label }),
  );
  protected readonly currencies = ['EUR'];

  // Missing when editing.
  private readonly startingBalance =
    viewChild<ElementRef<HTMLInputElement>>('startingBalance');
  private readonly amountError = signal<string | null>(null);
  protected readonly shownErrors = computed(() => {
    const amountError = this.amountError();
    return amountError ? [amountError] : this.errors();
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
      this.amountError.set(amountErrors[parsed.error](decimalPlaces(currency)));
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
}

const amountErrors = {
  invalid: () =>
    'Enter the starting balance as a number without thousands separators.',
  tooManyDecimals: (places: number) =>
    places === 0
      ? "The starting balance can't have decimal places. Leave out thousands separators."
      : `The starting balance can have at most ${places} decimal places. Leave out thousands separators.`,
  // The same text as the API's for its own, lower limit.
  tooLarge: () => 'The starting balance is too large.',
};
