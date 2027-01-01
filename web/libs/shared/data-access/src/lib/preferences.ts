import { HttpErrorResponse } from '@angular/common/http';
import {
  inject,
  Injectable,
  makeStateKey,
  signal,
  TransferState,
} from '@angular/core';
import type { CurrencyDisplay, CurrencyPosition } from './currency-format';
import type { DateFormat } from './date-format';
import type { Language } from './language';
import type { NumberFormat } from './number-format';
import type { FirstDayOfWeek } from './period';

/** What a User can choose, each independently of the others (ADR 0013). */
export interface Preferences {
  language: 'automatic' | Language;
  numberFormat: 'automatic' | NumberFormat;
  currencyPosition: 'automatic' | CurrencyPosition;
  currencyDisplay: 'automatic' | CurrencyDisplay;
  dateFormat: 'automatic' | DateFormat;
  /** `automatic` or an IANA name. This browser may not know every one that the API does. */
  timeZone: string;
  /** No "Automatic": Monday until the User chooses another one (ADR 0024). */
  firstDayOfWeek: FirstDayOfWeek;
}

const allAutomatic: Preferences = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
  dateFormat: 'automatic',
  timeZone: 'automatic',
  // Monday, the default (ADR 0024). A literal, not `defaultFirstDayOfWeek` from `period.ts`: that module
  // imports `FIRST_DAY_OF_WEEK`, which imports this one, so importing its value here would be circular.
  firstDayOfWeek: 'monday',
};

const preferencesKey = makeStateKey<Preferences>('preferences');

/**
 * What the signed-in User has chosen, for the tokens that resolve "Automatic", such as `LANGUAGE`. Everything else
 * uses those tokens. The app loads it before it starts; changes apply once the page is loaded anew.
 */
@Injectable({ providedIn: 'root' })
export class ChosenPreferences {
  private readonly transferState = inject(TransferState);
  private readonly chosen = signal(allAutomatic);
  // Set while the User's choice is unknown, because the request failed.
  private failedRequest: (() => Promise<Preferences>) | null = null;

  get value(): Preferences {
    return this.chosen();
  }

  /** Whether loading failed, so that `value` may not be what the User has chosen. Don't save anything based on it. */
  get unknown(): boolean {
    return this.failedRequest !== null;
  }

  /**
   * The server hands the result to the browser with the page, so that both show the same. Everything is automatic for a
   * visitor who isn't signed in, and also if the request fails. But then the User may have chosen something else, so
   * the server hands over nothing and the browser asks again.
   */
  async load(request: () => Promise<Preferences>): Promise<void> {
    const rendered = this.transferState.get(preferencesKey, null);
    if (rendered) {
      this.chosen.set(rendered);
      return;
    }
    try {
      this.chosen.set(await request());
    } catch (error) {
      if (!isSignedOut(error)) {
        this.failedRequest = request;
        return;
      }
    }
    this.failedRequest = null;
    this.transferState.set(preferencesKey, this.chosen());
  }

  /** Tries again if loading failed. Rejects if it fails again. Of what is on the page, only the time zone follows. */
  async loadIfUnknown(): Promise<void> {
    if (this.failedRequest) await this.load(this.failedRequest);
    if (this.unknown) throw new Error("The Preferences couldn't be loaded.");
  }
}

function isSignedOut(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}
