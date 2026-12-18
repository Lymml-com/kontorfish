# 7. API contract and the boundary between backend and web tooling

- Status: accepted, amended by [ADR 0008](0008-api-client-per-domain-and-signals.md)
- Date: 2026-12-18

## Context
The web app consumes the .NET API. Hand-written client types drift from the API without anyone noticing. Stories and unit tests also need API mocks that follow the contract. The backend and web halves use different toolchains, and Aspire (ADR 0006) already orchestrates services, so a second tool wrapping both halves would add little.

## Decision
- The API generates its **OpenAPI document at build time**, and the document is committed to the repository.
- **Orval** generates an Angular `HttpClient` client and MSW mock handlers from that document into an Nx library (`web/libs/api-client`). The generated code is committed, so contract changes show up in diffs. ADR 0008 replaces the single library with one client per domain and adds `httpResource` functions.
- A check regenerates both the document and the client and fails if either differs from what is committed.
- **Nx manages `web/` only.** The backend uses the plain `dotnet` CLI. The committed contract is what links the two halves.
- The web workspace uses npm, with the Node version pinned to 24.

## Considered options
- **Hey API (openapi-ts)**: popular, but still 0.x, and its mock generation is weaker.
- **ng-openapi-gen**: generates no mocks.
- **openapi-generator**: needs Java.
- **Nx wrapping the .NET projects as well**: overlaps with Aspire and the `dotnet` CLI for little gain, because the committed contract already makes backend contract changes touch `web/`.
- **pnpm**: is no longer bundled with Node through corepack, so it would be one more tool for contributors to install.

## Consequences
- Generated code sits in the repo and in diffs.
- Every API change must be followed by regenerating the contract, or the check fails.
