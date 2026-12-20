import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  RESPONSE_INIT,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AccountChanges,
  AccountsStore,
} from '@kontorfish/accounts/data-access';
import { AccountEditor } from '@kontorfish/accounts/ui';
import { MONEY_FORMAT } from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-edit-account-page',
  imports: [AccountEditor],
  template: `
    <kf-account-editor
      [status]="store.openedStatus()"
      [account]="store.opened()"
      [errors]="store.errors()"
      [format]="format"
      [saving]="store.saving()"
      (retry)="open()"
      (submitted)="save($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditAccountPage {
  protected readonly store = inject(AccountsStore);
  protected readonly format = inject(MONEY_FORMAT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps this page when the User goes straight from one Account's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());

    const response = inject(RESPONSE_INIT, { optional: true });
    // After another navigation, the server answers with a redirect to this page instead, which needs its own status.
    const isRequestedPage =
      !this.router.currentNavigation()?.previousNavigation;
    if (response && isRequestedPage) {
      effect(() => {
        if (this.store.openedStatus() === 'missing') response.status = 404;
      });
    }
  }

  protected open(): void {
    this.store.open(this.route.snapshot.params['accountId']);
  }

  protected async save({ name, type }: AccountChanges): Promise<void> {
    const account = this.store.opened();
    if (!account) return;
    const saved = await this.store.edit(account.id, { name, type });
    // The User may have moved on to another page or Account in the meantime.
    const isStillOpen =
      !this.destroyRef.destroyed && this.store.opened()?.id === account.id;
    if (saved && isStillOpen) {
      await this.router.navigateByUrl('/');
    }
  }
}
