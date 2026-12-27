import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import {
  StartingBalanceCorrection,
  StartingBalanceStore,
} from '@kontorfish/transactions/data-access';
import { StartingBalanceForm, Unavailable } from '@kontorfish/transactions/ui';
import { accountAddress } from '../page';

@Component({
  selector: 'kf-edit-starting-balance-page',
  imports: [StartingBalanceForm, Unavailable],
  template: `
    @if (store.startingBalance(); as startingBalance) {
      <kf-starting-balance-form
        [account]="startingBalance.account"
        [startingBalance]="startingBalance"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="accountAddress(startingBalance.account.id)"
        (submitted)="
          save(startingBalance.account.id, {
            ...$event,
            version: startingBalance.version,
          })
        "
        (deleted)="delete(startingBalance.account.id, startingBalance.version)"
      />
    } @else {
      <kf-unavailable
        item="startingBalance"
        [status]="store.startingBalanceStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditStartingBalancePage {
  protected readonly store = inject(StartingBalanceStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly route = inject(ActivatedRoute);
  protected readonly accountAddress = accountAddress;
  private readonly return = injectReturnAfter();

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.startingBalanceStatus() === 'missing');
  }

  protected open(): void {
    this.store.openStartingBalance(this.route.snapshot.params['accountId']);
  }

  protected save(
    accountId: string,
    startingBalance: StartingBalanceCorrection,
  ): Promise<void> {
    return this.returnAfter(
      accountId,
      this.store.editStartingBalance(accountId, startingBalance),
    );
  }

  protected delete(accountId: string, version: number): Promise<void> {
    return this.returnAfter(
      accountId,
      this.store.deleteStartingBalance(accountId, version),
    );
  }

  private returnAfter(
    accountId: string,
    succeeded: Promise<boolean>,
  ): Promise<void> {
    return this.return(
      succeeded,
      accountAddress(accountId),
      () => this.store.startingBalance()?.account.id === accountId,
    );
  }
}
