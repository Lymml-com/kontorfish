# 2. Tech stack

- Status: accepted; self-hosting part superseded by [ADR 0004](0004-single-container-image.md)
- Date: 2026-12-18

## Context
Kontorfish is a personal finance app that should be easy to self-host. It needs a backend, a web UI and a persistent store for accounts, transactions and budgets.

## Decision
- **Backend:** .NET 11 (ASP.NET Core).
- **Web UI:** Angular with server-side rendering, in an Nx workspace.
- **Database:** PostgreSQL, accessed through EF Core. The data (accounts, transactions, categories, budgets) is highly structured and needs transactions and consistent sums, so a relational database fits. Only one engine is supported for now: each extra engine means its own migrations and its own test run. SQLite stays a possible later addition, which is one reason money is stored as integers (ADR 0003).
- **Authentication:** built-in user accounts, plus optional OIDC login for self-hosters who already run an identity provider (Keycloak, Authentik, ...).
- **Self-hosting:** shipped as container images with a Docker Compose file in `deploy/`.

## Consequences
- Two runtimes to ship (the .NET API and the Node SSR server), so self-hosters run at least two containers plus the database.
- Self-hosters who want a single-file database can't have one for now.
