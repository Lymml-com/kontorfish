import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { accountTypeLabels, AccountTypeView } from '../account-types';

export interface AccountView {
  id: string;
  name: string;
  type: AccountTypeView;
}

/** The User's Accounts in the order given, or why there are none to see. */
@Component({
  selector: 'kf-account-list',
  imports: [RouterLink],
  templateUrl: './account-list.html',
  styleUrl: './account-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountList {
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  readonly accounts = input.required<readonly AccountView[]>();
  readonly retry = output();

  protected readonly typeLabels = accountTypeLabels;
}
