import { HttpErrorResponse } from '@angular/common/http';

/** Why the API rejected the input (ADR 0014). Without a code, it only said that it did, as for a malformed request. */
export interface InputError {
  reason: 'invalidInput';
  code?: string;
  /** The values for the message. */
  params?: Record<string, unknown>;
}

/** The payee that was sent by its ID doesn't exist any more. */
export interface UnknownPayeeError {
  reason: 'unknownPayee';
  payeeId: string;
}

/**
 * Reads errors like `errorsOf`, but if the payee that was sent doesn't exist any more, says which one it was and loads the
 * payees again.
 */
export function refreshingPayees<E extends { reason: string; code?: string }>(
  payeeId: string | null | undefined,
  loadPayees: () => void,
  errorsOf: (error: unknown) => E[],
): (error: unknown) => (E | UnknownPayeeError)[] {
  return (error) => {
    const errors = errorsOf(error);
    if (!payeeId || !errors.some(isPayeeUnknown)) return errors;
    loadPayees();
    return errors.map((each) =>
      isPayeeUnknown(each) ? { reason: 'unknownPayee', payeeId } : each,
    );
  };
}

function isPayeeUnknown({ code }: { code?: string }): boolean {
  return code === 'payee.unknown';
}

/** The errors that a 400 reports, at least one, or `null` if the request failed for another reason. */
export function readInputErrors(error: unknown): InputError[] | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) {
    return null;
  }
  const errors: unknown = error.error?.errors;
  if (!Array.isArray(errors) || errors.length === 0) {
    return [{ reason: 'invalidInput' }];
  }
  return errors.map(({ code, params }) => ({
    reason: 'invalidInput',
    code,
    params,
  }));
}
