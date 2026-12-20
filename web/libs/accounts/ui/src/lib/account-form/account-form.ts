import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { accountTypeLabels, AccountTypeView } from '../account-types';

export interface AccountFormValue {
  name: string;
  type: AccountTypeView;
  currency: string;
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
  readonly account = input<AccountFormValue>();
  readonly errors = input<readonly string[]>([]);
  readonly saving = input(false);
  readonly submitted = output<AccountFormValue>();

  protected readonly types = Object.entries(accountTypeLabels).map(
    ([value, label]) => ({ value, label }),
  );
  protected readonly currencies = ['EUR'];

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(name: string, type: string, currency: string): void {
    this.submitted.emit({ name, type: type as AccountTypeView, currency });
  }
}
