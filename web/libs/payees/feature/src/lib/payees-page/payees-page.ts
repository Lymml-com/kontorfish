import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { PayeeList } from '@kontorfish/payees/ui';

@Component({
  selector: 'kf-payees-page',
  imports: [PayeeList],
  template: `
    <kf-payee-list
      [status]="store.status()"
      [payees]="store.payees()"
      (retry)="store.load()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeesPage {
  protected readonly store = inject(PayeesStore);

  constructor() {
    // The store outlives this page, so each visit loads the list again.
    this.store.load();
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }
}
