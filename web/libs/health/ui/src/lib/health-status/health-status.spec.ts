import { TestBed } from '@angular/core/testing';
import { HealthStatus, HealthStatusView } from './health-status';

const healthy: HealthStatusView = {
  status: 'healthy',
  apiReachable: true,
  databaseReachable: true,
  migrationsApplied: true,
  version: '1.2.3',
};

describe('HealthStatus', () => {
  function render(health: HealthStatusView | null, loading = false) {
    const fixture = TestBed.createComponent(HealthStatus);
    fixture.componentRef.setInput('health', health);
    fixture.componentRef.setInput('loading', loading);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    return {
      component: fixture.componentInstance,
      button: page.querySelector('button') as HTMLButtonElement,
      status: () => page.querySelector('[role=status]')?.textContent?.trim(),
      check: (testId: string) =>
        page.querySelector(`[data-testid=${testId}]`)?.textContent?.trim(),
    };
  }

  it('shows every check of a healthy installation', () => {
    const { status, check } = render(healthy);

    expect(status()).toBe('Healthy');
    expect(check('api-reachable')).toBe('Reachable');
    expect(check('database-reachable')).toBe('Reachable');
    expect(check('migrations-applied')).toBe('Applied');
    expect(check('version')).toBe('1.2.3');
  });

  it('shows pending migrations', () => {
    const { status, check } = render({
      ...healthy,
      status: 'unhealthy',
      migrationsApplied: false,
    });

    expect(status()).toBe('Unhealthy');
    expect(check('migrations-applied')).toBe('Pending');
  });

  it('shows the migrations as unknown while the database is unreachable', () => {
    const { check } = render({
      ...healthy,
      status: 'unhealthy',
      databaseReachable: false,
      migrationsApplied: false,
    });

    expect(check('database-reachable')).toBe('Unreachable');
    expect(check('migrations-applied')).toBe('Unknown');
  });

  it('shows only the API check when the API is unreachable', () => {
    const { check } = render({
      status: 'unhealthy',
      apiReachable: false,
      databaseReachable: false,
      migrationsApplied: false,
      version: null,
    });

    expect(check('api-reachable')).toBe('Unreachable');
    expect(check('database-reachable')).toBeUndefined();
    expect(check('migrations-applied')).toBeUndefined();
    expect(check('version')).toBeUndefined();
  });

  it('says it is checking, and blocks another check, while loading', () => {
    const { status, button } = render(null, true);

    expect(status()).toBe('Checking…');
    expect(button.disabled).toBe(true);
  });

  it('asks for a refresh when "Check again" is clicked', () => {
    const { component, button } = render(healthy);
    const refresh = vi.fn();
    component.refresh.subscribe(refresh);

    button.click();

    expect(refresh).toHaveBeenCalledOnce();
  });
});
