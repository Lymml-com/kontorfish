import { HttpErrorResponse } from '@angular/common/http';

/** Why the API rejected the input (ADR 0014). Without a code, it only said that it did, as for a malformed request. */
export interface InputError {
  reason: 'invalidInput';
  code?: string;
  /** The values for the message. */
  params?: Record<string, unknown>;
}

/** Whether the API rejected the payee's ID, because it doesn't exist any more. */
export function isPayeeUnknown(error: unknown): boolean {
  return (
    readInputErrors(error)?.some(({ code }) => code === 'payee.unknown') ??
    false
  );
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
