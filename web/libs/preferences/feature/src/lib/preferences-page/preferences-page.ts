import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PreferencesStore } from '@kontorfish/preferences/data-access';
import {
  AutomaticPreferencesView,
  PreferencesForm,
  preferencesTranslations,
  PreferencesView,
} from '@kontorfish/preferences/ui';
import {
  AUTOMATIC_LANGUAGE,
  AUTOMATIC_NUMBER_FORMAT,
  FORMAT_LANGUAGE,
  LOAD_PAGE,
} from '@kontorfish/shared/data-access';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';

@Component({
  selector: 'kf-preferences-page',
  imports: [PreferencesForm],
  template: `
    <h2>{{ shared('preferences') }}</h2>
    @if (store.preferences(); as preferences) {
      <kf-preferences-form
        [preferences]="preferences"
        [automatic]="automatic"
        [formatLanguage]="formatLanguage"
        [saving]="store.saving()"
        [saveFailed]="store.saveFailed()"
        (submitted)="save($event)"
      />
    } @else if (store.status() === 'loading') {
      <p role="status">{{ shared('loading') }}</p>
    } @else {
      <p role="alert">{{ t('loadFailed') }}</p>
      <button type="button" (click)="store.load()">
        {{ shared('tryAgain') }}
      </button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreferencesPage {
  protected readonly t = injectTranslate(preferencesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly store = inject(PreferencesStore);
  protected readonly automatic: AutomaticPreferencesView = {
    language: inject(AUTOMATIC_LANGUAGE),
    numberFormat: inject(AUTOMATIC_NUMBER_FORMAT),
  };
  protected readonly formatLanguage = inject(FORMAT_LANGUAGE);
  private readonly router = inject(Router);
  private readonly loadPage = inject(LOAD_PAGE);

  constructor() {
    this.store.open();
  }

  protected async save(preferences: PreferencesView): Promise<void> {
    // The page that is open by then, because the User may have moved on.
    if (await this.store.save(preferences)) this.loadPage(this.router.url);
  }
}
