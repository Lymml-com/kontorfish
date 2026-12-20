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
}

const allAutomatic: Preferences = {
  language: 'automatic',
  numberFormat: 'automatic',
  currencyPosition: 'automatic',
  currencyDisplay: 'automatic',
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
   * The server hands the result to the browser with the page, so that both show the same. If the request fails, such
   * as for a visitor who isn't signed in, everything is automatic.
   */
  async load(request: () => Promise<Preferences>): Promise<void> {
    this.chosen =
      this.transferState.get(preferencesKey, null) ??
      (await request().catch(() => allAutomatic));
    this.transferState.set(preferencesKey, this.chosen);
  }
}
