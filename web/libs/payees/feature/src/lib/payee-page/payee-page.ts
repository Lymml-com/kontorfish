import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PayeePageStore } from '@kontorfish/payees/data-access';
import { PayeeOverview, PayeeUnavailable } from '@kontorfish/payees/ui';
import {
  answerNotFoundWhen,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-payee-page',
  imports: [PayeeOverview, PayeeUnavailable],
  template: `
    @if (store.payee(); as payee) {
      <kf-payee-overview [payee]="payee" [format]="format" />
    } @else {
      <kf-payee-unavailable
        page="payee"
        [status]="store.status()"
        (retry)="load()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeePage {
  protected readonly store = inject(PayeePageStore);
  protected readonly format = inject(MONEY_FORMAT);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    // The store outlives this page, so each visit loads the payee again.
    openForEachAddress(() => this.load());
    inject(DestroyRef).onDestroy(() => this.store.unload());
    answerNotFoundWhen(() => this.store.status() === 'missing');
  }

  protected load(): void {
    this.store.load(this.route.snapshot.params['payeeId']);
  }
}
