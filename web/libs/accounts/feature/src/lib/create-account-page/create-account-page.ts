import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AccountsStore,
  injectTimeZoneOnOtherDay,
  NewAccount,
} from '@kontorfish/accounts/data-access';
import { AccountForm } from '@kontorfish/accounts/ui';
import { MONEY_FORMAT } from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-create-account-page',
  imports: [AccountForm],
  template: `
    <kf-account-form
      [errors]="store.errors()"
      [format]="format"
      [saving]="store.saving()"
      [timeZoneOnOtherDay]="timeZoneOnOtherDay()"
      (submitted)="create($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateAccountPage {
  protected readonly store = inject(AccountsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly timeZoneOnOtherDay = injectTimeZoneOnOtherDay();
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.store.clearErrors();
  }

  protected async create(account: NewAccount): Promise<void> {
    const created = await this.store.create(account);
    // The User may have moved on to another page in the meantime.
    if (created && !this.destroyRef.destroyed) {
      await this.router.navigateByUrl('/');
    }
  }
}
