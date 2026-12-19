using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.DataProtection;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>The Data Protection keys that encrypt the session cookie. Every container on the same database shares them (ADR 0010).</summary>
public static class SessionKeys
{
    public static IServiceCollection AddSessionKeys(this IServiceCollection services, IConfiguration configuration)
    {
        // The build starts the API without a database to write the OpenAPI document; loading keys would log errors.
        if (string.IsNullOrWhiteSpace(configuration.GetConnectionString(DatabaseRegistration.ConnectionStringName)))
        {
            return services;
        }

        // Before AddDataProtection, whose own hosted service would load the keys without the lock.
        services.AddHostedService<FirstSessionKey>();
        services.AddDataProtection()
            // The default is the content root. Changing the name signs every User out.
            .SetApplicationName("Kontorfish")
            .PersistKeysToDbContext<KontorfishDbContext>();
        return services;
    }
}
