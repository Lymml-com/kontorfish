import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * Calls `open` for the page's address, and again whenever it changes: the router keeps the page when the User goes
 * straight from one address of it to another. Call it in the page's constructor.
 */
export function openForEachAddress(open: () => void): void {
  inject(ActivatedRoute)
    .paramMap.pipe(takeUntilDestroyed())
    .subscribe(() => open());
}

/** The address of an Account's page. The ID may come from the page's own address. */
export function accountAddress(accountId: string): string {
  return `/accounts/${encodeURIComponent(accountId)}`;
}

/**
 * Returns the function that goes to `address` once saving or deleting has succeeded, unless the User has moved on to
 * another page, or `isStillOpen` says that the page shows something else by then.
 */
export function injectReturnAfter(): (
  succeeded: Promise<boolean>,
  address: string,
  isStillOpen: () => boolean,
) => Promise<void> {
  const router = inject(Router);
  const destroyRef = inject(DestroyRef);
  return async (succeeded, address, isStillOpen) => {
    if ((await succeeded) && !destroyRef.destroyed && isStillOpen()) {
      await router.navigateByUrl(address);
    }
  };
}
