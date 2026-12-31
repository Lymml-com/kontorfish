import { LoadStatus } from '@kontorfish/shared/data-access';

/** For a whole list, which can't be missing: the API answers 404 only if the User has no Workspace of their own. */
export function withoutMissing(status: LoadStatus) {
  return status === 'missing' ? 'failed' : status;
}
