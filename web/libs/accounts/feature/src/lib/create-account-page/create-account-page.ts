import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { AccountsStore, NewAccount } from '@kontorfish/accounts/data-access';
import { AccountForm } from '@kontorfish/accounts/ui';
import { FORMAT_LANGUAGE } from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-create-account-page',
  imports: [AccountForm],
  template: `
    <kf-account-form
      [errors]="store.errors()"
      [language]="language"
      [saving]="store.saving()"
      (submitted)="create($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateAccountPage {
  protected readonly store = inject(AccountsStore);
  protected readonly language = inject(FORMAT_LANGUAGE);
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
