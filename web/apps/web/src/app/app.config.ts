import {
  ApplicationConfig,
  inject,
  Injector,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { authenticationTranslations } from '@kontorfish/authentication/ui';
import { loadPreferences } from '@kontorfish/preferences/data-access';
import { LANGUAGE, provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideClientHydration(
      withEventReplay(),
      // The server calls the API with the visitor's cookie. Their own page, which nobody may cache, can carry the answers.
      withHttpTransferCacheOptions({ includeRequestsWithAuthHeaders: true }),
    ),
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    provideApi(),
    // Authentication's too, because the session bar stands on every page.
    provideTranslations(
      async () => {
        const injector = inject(Injector);
        // LANGUAGE depends on them.
        await loadPreferences();
        return injector.get(LANGUAGE);
      },
      sharedTranslations,
      authenticationTranslations,
    ),
    AuthenticationStore,
  ],
};
