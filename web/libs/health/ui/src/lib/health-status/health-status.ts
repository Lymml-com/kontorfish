import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { injectTranslate } from '@kontorfish/shared/ui';
import { healthTranslations } from '../translations/health.translations';

/** The health of the installation as this component shows it. `null` means it is still loading. */
export interface HealthStatusView {
  status: 'healthy' | 'unhealthy';
  apiReachable: boolean;
  databaseReachable: boolean;
  migrationsApplied: boolean;
  version: string | null;
}

@Component({
  selector: 'kf-health-status',
  templateUrl: './health-status.html',
  styleUrl: './health-status.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HealthStatus {
  readonly health = input.required<HealthStatusView | null>();
  readonly loading = input(false);
  readonly refresh = output();

  protected readonly t = injectTranslate(healthTranslations);

  protected checkAgain(): void {
    if (!this.loading()) this.refresh.emit();
  }
}
