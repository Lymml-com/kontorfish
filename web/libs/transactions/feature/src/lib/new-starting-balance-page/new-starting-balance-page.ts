import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  injectToday,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import {
  StartingBalanceInput,
  StartingBalanceStore,
} from '@kontorfish/transactions/data-access';
import { Unavailable, StartingBalanceForm } from '@kontorfish/transactions/ui';
import { accountAddress } from '../page';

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
        [returnTo]="accountAddress(account.id)"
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
  protected readonly store = inject(StartingBalanceStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly today = injectToday();
  private readonly route = inject(ActivatedRoute);
  protected readonly accountAddress = accountAddress;
  private readonly return = injectReturnAfter();

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.formStatus() === 'missing');
  }

  protected open(): void {
    this.store.openForm(this.route.snapshot.params['accountId']);
  }

  protected add(
    accountId: string,
    startingBalance: StartingBalanceInput,
  ): Promise<void> {
    return this.return(
      this.store.addStartingBalance(accountId, startingBalance),
      accountAddress(accountId),
      () => this.store.formAccount()?.id === accountId,
    );
  }
}
