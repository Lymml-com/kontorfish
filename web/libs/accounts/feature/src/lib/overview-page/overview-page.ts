import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { AccountsStore } from '@kontorfish/accounts/data-access';
import { AccountList } from '@kontorfish/accounts/ui';
import { FORMAT_LANGUAGE } from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-overview-page',
  imports: [AccountList],
  template: `
    <kf-account-list
      [status]="store.status()"
      [accounts]="store.accounts()"
      [language]="language"
      (retry)="store.load()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewPage {
  protected readonly store = inject(AccountsStore);
  protected readonly language = inject(FORMAT_LANGUAGE);

  constructor() {
    // The store outlives this page, so each visit loads the list again.
    this.store.load();
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }
}
