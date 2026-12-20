import { Route } from '@angular/router';
import { PreferencesStore } from '@kontorfish/preferences/data-access';
import { preferencesTranslations } from '@kontorfish/preferences/ui';
import { loadTranslations } from '@kontorfish/shared/ui';
import { PreferencesPage } from './preferences-page/preferences-page';

// The route provides the store, not the page: a component's own providers would win over the fake that a story or
// test provides.
export const preferencesRoutes: Route[] = [
  {
    path: '',
    component: PreferencesPage,
    providers: [PreferencesStore],
    resolve: { translations: loadTranslations(preferencesTranslations) },
  },
];
