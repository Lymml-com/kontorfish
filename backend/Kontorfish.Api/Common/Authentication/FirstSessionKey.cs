using System.Data.Common;
using System.Security.Cryptography;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// Makes containers that start at the same time on a new database agree on one key. Without the lock, each
/// creates its own, and for up to a day a container rejects sessions encrypted with a key it hasn't seen.
/// </summary>
internal sealed class FirstSessionKey(IServiceScopeFactory scopes, IDataProtectionProvider dataProtection) : IHostedService
{
    // Any constant works, as long as it differs from MigrationLock.Key and FirstSignUpFilter's.
    private const long LockKey = 0x53657373696F6E;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<KontorfishDbContext>();
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", cancellationToken);
            // The first use loads the keys, and creates one if there is none.
            dataProtection.CreateProtector(nameof(FirstSessionKey)).Protect([]);
        }
        catch (Exception exception) when (exception is DbException or InvalidOperationException or CryptographicException)
        {
            // No database, or no table yet. The API starts anyway so that /api/health can say so; the keys load on first use.
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
