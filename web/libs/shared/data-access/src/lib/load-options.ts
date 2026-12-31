import { HttpResourceRequest } from '@angular/common/http';
import { injectRenderedAddress } from './provide-api';
import { loadTimeoutMs } from './resources';

/** The options with which a store's resources load. */
export interface LoadOptions {
  request: (request: HttpResourceRequest) => HttpResourceRequest;
}

export function injectLoadOptions(): LoadOptions {
  const atRenderedAddress = injectRenderedAddress();
  return {
    request: (request) => ({
      ...atRenderedAddress(request),
      timeout: loadTimeoutMs,
    }),
  };
}
