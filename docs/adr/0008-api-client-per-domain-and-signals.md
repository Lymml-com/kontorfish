# 8. One generated API client per domain, with signals by default

- Status: accepted
- Date: 2026-12-18
- Amends: [ADR 0007](0007-api-contract-and-web-tooling.md) (the single `web/libs/api-client` library and its `HttpClient`-only client)

## Context
ADR 0007 generated the whole API into one library, `web/libs/api-client`, that every domain's data-access library imported. Nothing stopped one domain from calling another domain's endpoints or using its mocks, which cuts across the domain boundaries of ADR 0005. The client also offered only `HttpClient` Observables, while the web app keeps its state in signals (NgRx SignalStore) and Angular now has `httpResource` for signal-based reads.

## Decision
- **One generated client per domain**, in that domain's folder: `web/libs/<domain>/api-client` (tags `type:api-client`, `scope:<domain>`). `web/orval.config.ts` has one entry per domain, filtered by the endpoint's OpenAPI tag. The OpenAPI document moves to `web/openapi/kontorfish.json`.
- **Domains are enforced through Nx module boundaries.** Each library carries `scope:<domain>` or `scope:shared`. A domain's libraries may import only their own domain and `scope:shared`; shared code imports only shared code; the app may import any scope. So a domain's api-client and its MSW mocks can only be imported from the same domain.
- **One base URL for all clients.** The generated clients request relative `/api/...` paths. `provideApi()` and `provideServerApi(url)` in `web/libs/shared/data-access` add an interceptor that prefixes the base URL (the page's origin in the browser, the API's internal address during SSR), without importing any domain library. The interceptor runs before Angular's transfer cache, so SSR responses are still handed to the browser.
- **Signals by default.** Orval generates `httpResource` functions for reads next to the `HttpClient` services (`retrievalClient: 'both'`). Stores load through the resource functions; they use the Observable methods only when they need RxJS (combining streams, cancellation, writes).

## Considered options
- **Keep one global client** and only restrict who imports it: a domain could still call every endpoint and use every mock.
- **A base-URL token per domain** (Orval's `override.angular.baseUrl`): the shared setup would have to import every domain's client to provide its token.
- **`httpResource` only**: some cases are clearer as Observables, and writes are not reads.
- **`HttpClient` only** (ADR 0007): every store would convert Observables to signals by hand.

## Consequences
- Adding a domain means adding its Orval entry and its `api-client` library; endpoints need the matching OpenAPI tag.
- A schema used by several domains is generated into each of them. So is an endpoint that several domains need: it carries the tag of each.
- `HttpTestingController` has no request timeout, so tests of a timeout go through Angular's fetch backend with a stubbed `fetch`.
