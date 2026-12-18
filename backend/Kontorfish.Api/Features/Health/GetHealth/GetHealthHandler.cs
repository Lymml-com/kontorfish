using System.Reflection;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Health.GetHealth;

public sealed class GetHealthHandler(KontorfishDbContext db)
{
    private static readonly string Version =
        typeof(GetHealthHandler).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
        ?? "unknown";

    public async Task<GetHealthResponse> HandleAsync(CancellationToken cancellationToken)
    {
        var databaseReachable = await db.Database.CanConnectAsync(cancellationToken);
        var migrationsApplied = databaseReachable
            && !(await db.Database.GetPendingMigrationsAsync(cancellationToken)).Any();

        var status = databaseReachable && migrationsApplied ? HealthStatus.Healthy : HealthStatus.Unhealthy;
        return new GetHealthResponse(status, databaseReachable, migrationsApplied, Version);
    }
}
