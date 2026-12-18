using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Kontorfish.Api.Common.Database;

public static class DatabaseRegistration
{
    /// <summary>Name of the connection string, read from <c>ConnectionStrings:kontorfish</c> (env: <c>ConnectionStrings__kontorfish</c>). The AppHost names its database resource the same.</summary>
    public const string ConnectionStringName = "kontorfish";

    public static IServiceCollection AddKontorfishDatabase(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(ConnectionStringName);
        services.AddDbContext<KontorfishDbContext>(options => Configure(options, connectionString));
        return services;
    }

    internal static void Configure(DbContextOptionsBuilder options, string? connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            options.UseNpgsql();
        }
        else
        {
            options.UseNpgsql(connectionString);
        }

        options.ReplaceService<IHistoryRepository, AdvisoryLockHistoryRepository>();
    }
}
