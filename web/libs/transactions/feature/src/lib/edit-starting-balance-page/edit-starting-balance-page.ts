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
  StartingBalanceInput,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  StartingBalanceForm,
  StartingBalanceUnavailable,
} from '@kontorfish/transactions/ui';

@Component({
  selector: 'kf-edit-starting-balance-page',
  imports: [StartingBalanceForm, StartingBalanceUnavailable],
  template: `
    @if (store.startingBalance(); as startingBalance) {
      <kf-starting-balance-form
        [account]="startingBalance.account"
        [startingBalance]="startingBalance"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo(startingBalance.account.id)"
        (submitted)="save(startingBalance.account.id, $event)"
        (deleted)="delete(startingBalance.account.id)"
      />
    } @else {
      <kf-starting-balance-unavailable
        [status]="store.startingBalanceStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditStartingBalancePage {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps this page when the User goes straight from one Account's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.startingBalanceStatus() === 'missing');
  }

  protected open(): void {
    this.store.openStartingBalance(this.route.snapshot.params['accountId']);
  }

  protected returnTo(accountId: string): string {
    return `/accounts/${accountId}`;
  }

  protected save(
    accountId: string,
    startingBalance: StartingBalanceInput,
  ): Promise<void> {
    return this.returnAfter(
      accountId,
      this.store.editStartingBalance(accountId, startingBalance),
    );
  }

  protected delete(accountId: string): Promise<void> {
    return this.returnAfter(
      accountId,
      this.store.deleteStartingBalance(accountId),
    );
  }

  private async returnAfter(
    accountId: string,
    succeeded: Promise<boolean>,
  ): Promise<void> {
    // The User may have moved on to another page or Account in the meantime.
    const isStillOpen = () =>
      !this.destroyRef.destroyed &&
      this.store.startingBalance()?.account.id === accountId;
    if ((await succeeded) && isStillOpen()) {
      await this.router.navigateByUrl(this.returnTo(accountId));
    }
  }
}
