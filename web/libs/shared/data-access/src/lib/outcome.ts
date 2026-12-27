import { HttpErrorResponse } from '@angular/common/http';

/** Whether the request may have succeeded: it timed out, or its answer got lost on the way or in a proxy. */
export function isOutcomeUnknown(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status < 400 || error.status === 502 || error.status === 504)
  );
}

/** Whether what the request was about doesn't exist, or the User can't reach it. */
export function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

/** Whether what the request was about has changed since it was loaded, so that nothing was saved or deleted. */
export function isOutdated(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409;
}
