import { HttpErrorResponse } from '@angular/common/http';
import { inject, PendingTasks } from '@angular/core';
import {
  GetHealthResponse,
  HealthService,
} from '@kontorfish/health/api-client';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import { firstValueFrom, timeout } from 'rxjs';

// A hung API must not hold up server-side rendering.
const requestTimeoutMs = 5_000;

/** What the health page shows. `apiReachable` is false when the API gave no health answer at all. */
export interface HealthReport {
  status: 'healthy' | 'unhealthy';
  apiReachable: boolean;
  databaseReachable: boolean;
  migrationsApplied: boolean;
  version: string | null;
}

interface HealthState {
  report: HealthReport | null;
  loading: boolean;
}

export const HealthStore = signalStore(
  withState<HealthState>({ report: null, loading: false }),
  withMethods(
    (
      store,
      api = inject(HealthService),
      pendingTasks = inject(PendingTasks),
    ) => ({
      // PendingTasks keeps the app unstable until the report is stored, so SSR renders it.
      load: () =>
        pendingTasks.run(async () => {
          patchState(store, { loading: true });
          const report = await firstValueFrom(
            api.getHealth().pipe(timeout(requestTimeoutMs)),
          ).then(toReport, fromError);
          patchState(store, { report, loading: false });
        }),
    }),
  ),
  withHooks({ onInit: (store) => store.load() }),
);

function toReport(health: GetHealthResponse): HealthReport {
  return { ...health, apiReachable: true };
}

function fromError(error: unknown): HealthReport {
  // The API answers 503 with the same body when it is unhealthy.
  if (error instanceof HttpErrorResponse && isHealthResponse(error.error)) {
    return toReport(error.error);
  }
  return {
    status: 'unhealthy',
    apiReachable: false,
    databaseReachable: false,
    migrationsApplied: false,
    version: null,
  };
}

function isHealthResponse(body: unknown): body is GetHealthResponse {
  return (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    'databaseReachable' in body
  );
}
