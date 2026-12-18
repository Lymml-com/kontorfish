import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HealthStore } from '@kontorfish/health/data-access';
import { HealthStatus } from '@kontorfish/health/ui';

@Component({
  selector: 'kf-health-page',
  imports: [HealthStatus],
  template: `
    <kf-health-status
      [health]="store.report()"
      [loading]="store.loading()"
      (refresh)="store.load()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HealthPage {
  protected readonly store = inject(HealthStore);
}
