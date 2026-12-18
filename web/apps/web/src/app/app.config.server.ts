import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { provideServerApi } from '@kontorfish/shared/data-access';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

// The API's internal address: injected by Aspire in development. The fallback is the API's
// own launch profile, for `npm start` next to `dotnet run`.
const apiBaseUrl = process.env['API_BASE_URL'] ?? 'http://localhost:5180';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    provideServerApi(apiBaseUrl),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
