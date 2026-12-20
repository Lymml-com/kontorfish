import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  injectTranslate,
  MoneyFormat,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import {
  AccountForm,
  AccountFormError,
  AccountFormValue,
  EditedAccountView,
} from '../account-form/account-form';
import { accountsTranslations } from '../translations/accounts.translations';

/** The form for an existing Account, or why there is none to edit. */
@Component({
  selector: 'kf-account-editor',
  imports: [AccountForm, RouterLink],
  templateUrl: './account-editor.html',
  styleUrl: './account-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountEditor {
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  /** Set once the status is `loaded`. */
  readonly account = input<EditedAccountView>();
  readonly errors = input<readonly AccountFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly saving = input(false);
  readonly retry = output();
  readonly submitted = output<AccountFormValue>();

  protected readonly t = injectTranslate(accountsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
