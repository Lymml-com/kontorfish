# Backend

.NET 11 API in vertical slices. Read before changing structure: [ADR 0005](../docs/adr/0005-code-structure.md) (slices, no mediator) and [ADR 0006](../docs/adr/0006-aspire-for-development-and-integration-tests.md) (Aspire, integration tests). Commands and the project list are in [README.md](README.md).

## Rules

- One use case = one folder: `Kontorfish.Api/Features/<Feature>/<UseCase>/`. It holds the endpoint, the request and response types and the handler.
- A slice never uses another slice's types, not even one in the same feature. Duplicate small things instead.
- Code shared on purpose goes in `Kontorfish.Api/Common/` (not `Shared`: the analyzers reject that name). `Common` never uses a slice.
- Read and save what belongs to a Workspace only through `Common/Workspaces/WorkspaceMembership.cs` or a query built on it, such as `AccountsOf`. Answer 404 if the User isn't a member, before checking the input: take the body as `JsonBody<T>`, because ASP.NET Core answers an invalid one with 400 before the handler runs. Nothing enforces this rule, so cover it with an integration test.
- No mediator library (MediatR or similar). The endpoint calls its handler directly.
- Architecture tests in `Kontorfish.Api.Tests/Architecture/` enforce the other rules. If one fails, fix the code, not the test.

## Adding a slice

Copy the reference slice `Kontorfish.Api/Features/Health/GetHealth/`.

1. Create `Kontorfish.Api/Features/<Feature>/<UseCase>/`, namespace `Kontorfish.Api.Features.<Feature>.<UseCase>`.
2. Add `<UseCase>Request.cs` (if the use case takes input) and `<UseCase>Response.cs` as records.
3. Add `<UseCase>Handler.cs`: a sealed class that takes its dependencies (for example `KontorfishDbContext`) in its constructor and exposes `HandleAsync`.
4. Add `<UseCase>Endpoint.cs`: a `public sealed class <UseCase>Endpoint : IEndpoint` with no constructor parameters. In `MapEndpoint`, map one route relative to `/api`, take dependencies as lambda parameters, create the handler with `new` and call it. Add `.WithName("<UseCase>")`, `.WithTags("<Feature>")` and a `.Produces<T>(status)` for every response that the return type doesn't declare, so the OpenAPI contract is complete (`Results<...>` and typed results such as `Ok<T>` declare theirs, but never the 401). The endpoint needs a session by default and then answers 401 without one; add `.AllowAnonymous()` and an entry in `OpenEndpointsTests` only if it must work before signing in.
5. Don't register anything: `EndpointDiscovery` finds every `IEndpoint` at startup.
6. Tests: an integration test in `Kontorfish.Api.IntegrationTests/Features/<Feature>/<UseCase>Tests.cs` that calls the route over HTTP (see `GetHealthTests.cs`). Take `SharedApp` in the constructor and call `GetNewInstanceAsync`, which empties the database; start an own app with `KontorfishApp.StartAsync` only if the test stops a resource or depends on how the app starts. Then unit tests in `Kontorfish.Api.Tests` for the slice's behavior (see its `GetHealthTests.cs`), enough to keep CI's minimum line coverage, which only counts unit tests. Don't test what ASP.NET Core, EF Core or Aspire do themselves.
7. If the slice needs a schema change, add a migration (command in the README).
8. The build rewrites the OpenAPI document in `web/openapi/`. From `web/`, run `npm run contract:generate` and commit the document and the generated client with the slice. The tag decides which web domain's client gets the endpoint; a new tag needs its own entry in `web/orval.config.ts` (see `web/CLAUDE.md`).
9. From `backend/`: `dotnet build Kontorfish.slnx`, `dotnet format Kontorfish.slnx --verify-no-changes`, `dotnet test --solution Kontorfish.slnx`.
