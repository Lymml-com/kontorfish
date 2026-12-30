import {
  injectRenderedAddress,
  loadTimeoutMs,
  statusOf,
} from '@kontorfish/shared/data-access';

/** The options with which every resource of this domain loads. */
export function injectLoadOptions() {
  const atRenderedAddress = injectRenderedAddress();
  return {
    request: (request: Parameters<typeof atRenderedAddress>[0]) => ({
      ...atRenderedAddress(request),
      timeout: loadTimeoutMs,
    }),
  };
}

/** For a whole list, which can't be missing: the API answers 404 only if the User has no Workspace of their own. */
export function withoutMissing(status: ReturnType<typeof statusOf>) {
  return status === 'missing' ? 'failed' : status;
}
