import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { PayeesStore } from '@kontorfish/payees/data-access';
import { PayeeList } from '@kontorfish/payees/ui';
import {
  DATE_FORMAT,
  injectPagePeriod,
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';
import { PeriodField } from '@kontorfish/shared/ui';

@Component({
  selector: 'kf-payees-page',
  imports: [PayeeList, PeriodField],
  template: `
    <kf-payee-list
      [status]="store.status()"
      [payees]="store.payees()"
      [unknownPayee]="store.unknownPayee()"
      [format]="format"
      (retry)="load()"
    >
      <kf-period-field
        [period]="pagePeriod.period()"
        [days]="store.days()"
        [dateFormat]="dateFormat"
        [today]="pagePeriod.today()"
        [neighbours]="pagePeriod.neighbours()"
        (chosen)="pagePeriod.choose($event)"
      />
    </kf-payee-list>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeesPage {
  protected readonly store = inject(PayeesStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly pagePeriod = injectPagePeriod();

  constructor() {
    // The store outlives this page, so each visit loads the list again.
    this.load();
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }

  protected load(): void {
    this.store.load(this.pagePeriod.period);
  }
}
