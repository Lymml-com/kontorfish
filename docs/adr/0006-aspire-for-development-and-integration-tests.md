# 6. Aspire for local development and integration tests

- Status: accepted, amended by [ADR 0015](0015-recurring-transactions.md)
- Date: 2026-12-18

## Context
Local development needs PostgreSQL, the .NET API and the Angular SSR app running together and wired to each other. Integration tests need a real PostgreSQL: the EF Core in-memory provider hides SQL behaviour.

## Decision
- **.NET Aspire** orchestrates local development. `Kontorfish.AppHost` lives in `backend/`, in the same solution. It starts PostgreSQL, runs the migration step (ADR 0004), and then starts the API and the Angular SSR dev server.
- **Integration tests boot the same AppHost** using Aspire's testing support, limited to PostgreSQL and the API so that test runs don't start Node.
- No Testcontainers and no EF in-memory provider.

## Considered options
- **Docker Compose for PostgreSQL**, with the API and web started by hand: one tool fewer, but every contributor wires the services together themselves.
- **Testcontainers** for integration tests: a second way to start the same infrastructure, next to Aspire.

## Consequences
- Running the full stack needs the .NET SDK and Docker, even for web-only contributors. Storybook works without either.
- Development runs each process separately, while production runs them in one container (ADR 0004). End-to-end tests against the built image cover that difference.
