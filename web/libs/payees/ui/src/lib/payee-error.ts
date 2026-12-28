import { InputErrorView } from '@kontorfish/shared/ui';

/** Why a payee was neither renamed nor merged. */
export type PayeeError =
  | { reason: 'notSaved' | 'maybeSaved' }
  /** It, or the payee to keep, doesn't exist any more. */
  | { reason: 'missing' }
  /** It, or the payee to keep, has changed since the User saw it. */
  | { reason: 'outdated' }
  | ({ reason: 'invalidInput' } & InputErrorView);
