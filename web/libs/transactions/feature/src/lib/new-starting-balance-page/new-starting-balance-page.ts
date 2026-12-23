import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';
import {
  injectToday,
  StartingBalanceInput,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { Unavailable, StartingBalanceForm } from '@kontorfish/transactions/ui';

@Component({
  selector: 'kf-new-starting-balance-page',
  imports: [Unavailable, StartingBalanceForm],
  template: `
    @if (store.formAccount(); as account) {
      <kf-starting-balance-form
        [account]="account"
        [today]="today()"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo(account.id)"
        (submitted)="add(account.id, $event)"
      />
    } @else {
      <kf-unavailable
        item="account"
        [status]="store.formStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewStartingBalancePage {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly today = injectToday();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps this page when the User goes straight from one Account's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.formStatus() === 'missing');
  }

  protected open(): void {
    this.store.openForm(this.route.snapshot.params['accountId']);
  }

  protected returnTo(accountId: string): string {
    return `/accounts/${accountId}`;
  }

  protected async add(
    accountId: string,
    startingBalance: StartingBalanceInput,
  ): Promise<void> {
    const added = await this.store.addStartingBalance(
      accountId,
      startingBalance,
    );
    // The User may have moved on to another page or Account in the meantime.
    const isStillOpen =
      !this.destroyRef.destroyed && this.store.formAccount()?.id === accountId;
    if (added && isStillOpen) {
      await this.router.navigateByUrl(this.returnTo(accountId));
    }
  }
}
