import { HttpResourceRef } from '@angular/common/http';

// A hung API must not hold up server-side rendering.
export const loadTimeoutMs = 5_000;
// For requests a User is waiting for.
export const saveTimeoutMs = 10_000;

/** `missing`: the Account, transaction or starting balance doesn't exist, or the User can't reach it. */
export type AccountStatus = 'loading' | 'missing' | 'failed' | 'loaded';

/** Something to load. A new object is a new request, which drops the old answer and one still to come. */
export interface Opened {
  id: string;
}

/** It comes from the page's address and must not lead to another endpoint. */
export function toOpened(id: string): Opened {
  return { id: encodeURIComponent(id) };
}

export function statusOf(resource: HttpResourceRef<unknown>): AccountStatus {
  if (resource.isLoading() || resource.status() === 'idle') return 'loading';
  if (resource.hasValue()) return 'loaded';
  return resource.statusCode() === 404 ? 'missing' : 'failed';
}

/** Never an earlier state, which a resource keeps while it loads the same address again. */
export function currentValueOf<T>(
  resource: HttpResourceRef<T | undefined>,
): T | undefined {
  return !resource.isLoading() && resource.hasValue()
    ? resource.value()
    : undefined;
}
