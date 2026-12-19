import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { provideApi } from '@kontorfish/shared/data-access';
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
    AuthenticationStore,
  ],
};
