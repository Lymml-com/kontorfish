import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { provideServerApi } from '@kontorfish/shared/data-access';
import { apiBaseUrl } from '../api-base-url.mjs';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    provideServerApi(apiBaseUrl),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
