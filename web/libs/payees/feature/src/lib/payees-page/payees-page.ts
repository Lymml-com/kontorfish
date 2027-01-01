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
  LANGUAGE,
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
      [language]="language"
      [format]="format"
      (retry)="load()"
    >
      <kf-period-field
        [period]="period()"
        [days]="store.days()"
        [dateFormat]="dateFormat"
        [today]="today()"
        [neighbours]="neighbours()"
        (chosen)="choosePeriod($event)"
      />
    </kf-payee-list>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeesPage {
  protected readonly store = inject(PayeesStore);
  protected readonly language = inject(LANGUAGE);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly pagePeriod = injectPagePeriod();
  protected readonly period = this.pagePeriod.period;
  protected readonly today = this.pagePeriod.today;
  protected readonly neighbours = this.pagePeriod.neighbours;
  protected readonly choosePeriod = this.pagePeriod.choose;

  constructor() {
    // The store outlives this page, so each visit loads the list again.
    this.load();
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }

  protected load(): void {
    this.store.load(this.period);
  }
}
