import { HttpErrorResponse } from '@angular/common/http';
import { computed } from '@angular/core';
import {
  GetHealthResponse,
  getHealthResource,
} from '@kontorfish/health/api-client';
import { injectRenderedAddress } from '@kontorfish/shared/data-access';
import {
  signalStore,
  withComputed,
  withMethods,
  withProps,
} from '@ngrx/signals';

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

export const HealthStore = signalStore(
  // The resource keeps server-side rendering waiting until the API has answered.
  withProps(() => {
    const atRenderedAddress = injectRenderedAddress();
    return {
      _health: getHealthResource({
        request: (request) => ({
          ...atRenderedAddress(request),
          timeout: requestTimeoutMs,
        }),
      }),
    };
  }),
  withComputed(({ _health }) => ({
    loading: _health.isLoading,
    report: computed((): HealthReport | null => {
      if (_health.hasValue()) return toReport(_health.value());
      const error = _health.error();
      return error ? fromError(error) : null;
    }),
  })),
  withMethods(({ _health }) => ({
    load: () => {
      _health.reload();
    },
  })),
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
