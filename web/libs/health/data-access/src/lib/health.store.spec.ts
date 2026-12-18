import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HealthStore } from './health.store';

describe('HealthStore', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HealthStore],
    });
    return {
      store: TestBed.inject(HealthStore),
      http: TestBed.inject(HttpTestingController),
    };
  }

  // Server-side rendering waits for the app to be stable, so the report must be in place by then.
  const stable = () => TestBed.inject(ApplicationRef).whenStable();

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('reports healthy when the API answers 200', async () => {
    const { store, http } = setup();

    http.expectOne('/api/health').flush({
      status: 'healthy',
      databaseReachable: true,
      migrationsApplied: true,
      version: '1.2.3',
    });
    await stable();

    expect(store.loading()).toBe(false);
    expect(store.report()).toEqual({
      status: 'healthy',
      apiReachable: true,
      databaseReachable: true,
      migrationsApplied: true,
      version: '1.2.3',
    });
  });

  it("reports the API's unhealthy answer when it answers 503", async () => {
    const { store, http } = setup();

    http.expectOne('/api/health').flush(
      {
        status: 'unhealthy',
        databaseReachable: true,
        migrationsApplied: false,
        version: '1.2.3',
      },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await stable();

    expect(store.report()).toEqual({
      status: 'unhealthy',
      apiReachable: true,
      databaseReachable: true,
      migrationsApplied: false,
      version: '1.2.3',
    });
  });

  it('reports unhealthy and the API unreachable when the request fails', async () => {
    const { store, http } = setup();

    http.expectOne('/api/health').error(new ProgressEvent('error'));
    await stable();

    expect(store.report()).toEqual({
      status: 'unhealthy',
      apiReachable: false,
      databaseReachable: false,
      migrationsApplied: false,
      version: null,
    });
  });

  it('reports the API unreachable when something else answers with an error', async () => {
    const { store, http } = setup();

    http.expectOne('/api/health').flush('<html>Bad Gateway</html>', {
      status: 502,
      statusText: 'Bad Gateway',
    });
    await stable();

    expect(store.report()?.status).toBe('unhealthy');
    expect(store.report()?.apiReachable).toBe(false);
  });

  it('reports the API unreachable when it does not answer within 5 seconds', async () => {
    vi.useFakeTimers();
    try {
      const { store, http } = setup();
      const request = http.expectOne('/api/health');

      await vi.advanceTimersByTimeAsync(5_000);

      expect(request.cancelled).toBe(true);
      expect(store.report()?.status).toBe('unhealthy');
      expect(store.report()?.apiReachable).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
