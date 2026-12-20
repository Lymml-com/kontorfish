import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, makeStateKey, TransferState } from '@angular/core';
import type { CurrencyDisplay, CurrencyPosition } from './currency-format';
import type { Language } from './language';
import type { NumberFormat } from './number-format';

/** What a User can choose, each independently of the others (ADR 0013). */
export interface Preferences {
  language: 'automatic' | Language;
  numberFormat: 'automatic' | NumberFormat;
  currencyPosition: 'automatic' | CurrencyPosition;
  currencyDisplay: 'automatic' | CurrencyDisplay;
  /** `automatic` or an IANA name. This browser may not know every one that the API does. */
  timeZone: string;
}

const allAutomatic: Preferences = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
  timeZone: 'automatic',
};

const preferencesKey = makeStateKey<Preferences>('preferences');

/**
 * What the signed-in User has chosen, for the tokens that resolve "Automatic", such as `LANGUAGE`. Everything else
 * uses those tokens. The app loads it before it starts; changes apply once the page is loaded anew.
 */
@Injectable({ providedIn: 'root' })
export class ChosenPreferences {
  private readonly transferState = inject(TransferState);
  private chosen = allAutomatic;

  get value(): Preferences {
    return this.chosen;
  }

  /**
   * The server hands the result to the browser with the page, so that both show the same. Everything is automatic for a
   * visitor who isn't signed in, and also if the request fails. But then the User may have chosen something else, so
   * the server hands over nothing and the browser asks again.
   */
  async load(request: () => Promise<Preferences>): Promise<void> {
    const rendered = this.transferState.get(preferencesKey, null);
    if (rendered) {
      this.chosen = rendered;
      return;
    }
    try {
      this.chosen = await request();
    } catch (error) {
      if (!isSignedOut(error)) return;
    }
    this.transferState.set(preferencesKey, this.chosen);
  }
}

function isSignedOut(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}
