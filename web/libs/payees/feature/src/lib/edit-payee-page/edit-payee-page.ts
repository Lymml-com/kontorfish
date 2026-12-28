import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { OpenedPayee, PayeesStore } from '@kontorfish/payees/data-access';
import { PayeeForm, PayeeUnavailable } from '@kontorfish/payees/ui';
import {
  answerNotFoundWhen,
  injectReturnAfter,
  openForEachAddress,
} from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-edit-payee-page',
  imports: [PayeeForm, PayeeUnavailable],
  template: `
    @if (store.opened(); as payee) {
      <kf-payee-form
        [name]="payee.name"
        [errors]="store.editErrors()"
        [saving]="store.saving()"
        (submitted)="rename(payee, $event)"
      />
    } @else {
      <kf-payee-unavailable [status]="store.openedStatus()" (retry)="open()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditPayeePage {
  protected readonly store = inject(PayeesStore);
  private readonly route = inject(ActivatedRoute);
  private readonly returnAfter = injectReturnAfter();

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    this.store.open(this.route.snapshot.params['payeeId']);
  }

  protected rename({ id, version }: OpenedPayee, name: string): Promise<void> {
    return this.returnAfter(
      this.store.rename(id, { name, version }),
      '/payees',
      () => this.store.opened()?.id === id,
    );
  }
}
