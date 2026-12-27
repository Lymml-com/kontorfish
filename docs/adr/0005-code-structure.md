# 5. Code structure: vertical slices in the backend, layered libraries in the web app

- Status: accepted, amended by [ADR 0010](0010-authentication.md) and [ADR 0015](0015-recurring-transactions.md)
- Date: 2026-12-18

## Context
Much of Kontorfish's code will be written by AI coding agents as well as people. Agents work best when every piece of code has the same predictable shape and when drift from that shape fails the build, instead of relying on a reviewer to notice.

## Decision
**Backend**
- Code is organised as **vertical slices**: `Features/<Feature>/<UseCase>/` holds the endpoint mapping, request and response types and the handler for one use case.
- Endpoints are minimal APIs. Each slice registers itself through a small convention that is discovered at startup.
- **No mediator library.** A slice calls its handler directly.
- One slice doesn't use another slice's internals. Code that is shared on purpose lives in an explicit shared area.
- **Architecture tests** enforce these rules.
- Projects: `Kontorfish.Api`, `Kontorfish.Api.Tests` (unit), `Kontorfish.Api.IntegrationTests`, `Kontorfish.AppHost`, `Kontorfish.ServiceDefaults`.

**Web**
- Nx libraries are layered as **feature**, **ui** and **data-access**. Nx module-boundary tags enforce the direction of dependencies through ESLint.
- ui components only have inputs and outputs. Feature components read and write state through stores. Data-access wraps the generated API client (ADR 0007).
- State lives in **NgRx SignalStore** stores.

**Both**
- `backend/CLAUDE.md` and `web/CLAUDE.md` describe how to add a slice or a feature.

## Considered options
- **Layered backend** (Api / Application / Domain / Infrastructure): with no features yet, the layers would be empty ceremony, and a single change touches every layer.
- **MediatR**: adds indirection a slice doesn't need, and it is commercially licensed since 2025.
- **Plain signal services** instead of SignalStore: less structure, so stores would drift in shape.

## Consequences
- Adding a use case means adding one folder, and reading one means opening one folder.
- Code that is duplicated between slices is accepted until a shared abstraction is clearly worth it.
