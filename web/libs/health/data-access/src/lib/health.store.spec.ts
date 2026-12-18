import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HealthStore } from './health.store';

// Server-side rendering waits for the app to be stable, so the report must be in place by then.
const stable = () => TestBed.inject(ApplicationRef).whenStable();

const healthy = {
  status: 'healthy',
  databaseReachable: true,
  migrationsApplied: true,
  version: '1.2.3',
};

describe('HealthStore', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HealthStore],
    });
    const store = TestBed.inject(HealthStore);
    TestBed.tick();
    return { store, http: TestBed.inject(HttpTestingController) };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('reports healthy when the API answers 200', async () => {
    const { store, http } = setup();

    http.expectOne('/api/health').flush(healthy);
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

  it('is loading, and keeps the app unstable, until the API answers', async () => {
    const { store, http } = setup();
    let isStable: boolean | undefined;
    const subscription = TestBed.inject(ApplicationRef).isStable.subscribe(
      (value) => (isStable = value),
    );

    expect(store.loading()).toBe(true);
    expect(store.report()).toBeNull();
    expect(isStable).toBe(false);

    http.expectOne('/api/health').flush(healthy);
    await stable();

    expect(isStable).toBe(true);
    subscription.unsubscribe();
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

  it('asks the API again when told to load', async () => {
    const { store, http } = setup();
    http.expectOne('/api/health').error(new ProgressEvent('error'));
    await stable();

    store.load();
    TestBed.tick();
    http.expectOne('/api/health').flush(healthy);
    await stable();

    expect(store.report()?.status).toBe('healthy');
  });
});

describe('HealthStore against an API that never answers', () => {
  // The timeout lives in Angular's fetch backend, so this test goes through fetch itself.
  const hangingFetch = (_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) =>
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason),
      ),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(hangingFetch));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reports the API unreachable after 5 seconds', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withFetch()), HealthStore],
    });
    const store = TestBed.inject(HealthStore);
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(store.report()).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(store.loading()).toBe(false);
    expect(store.report()?.status).toBe('unhealthy');
    expect(store.report()?.apiReachable).toBe(false);
  });
});
