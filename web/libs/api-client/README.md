# api-client

Generated from the API's OpenAPI document (ADR 0007). Don't edit anything here by hand except `orval.config.ts`, `src/index.ts` and `src/mocks.ts`.

- `openapi/kontorfish.json`: the contract, written by `dotnet build` of `backend/Kontorfish.Api`.
- `src/lib/generated/`: the Angular `HttpClient` services, models and MSW handlers, written by Orval.
- `@kontorfish/api-client`: the services, models and base-URL providers. Only `type:data-access` libraries may import it.
- `@kontorfish/api-client/mocks`: the MSW handlers, for Storybook and tests.

Regenerate with `npm run contract:generate`; `npm run contract:check` fails if the committed files are stale.
