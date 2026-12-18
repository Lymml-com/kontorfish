using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Kontorfish.Api.Common.Database;

/// <summary>
/// Used by <c>dotnet ef</c> and the migration bundle, so neither runs the API's Program.cs.
/// The connection string comes from <c>--connection</c> or from <c>ConnectionStrings__kontorfish</c>.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<KontorfishDbContext>
{
    public KontorfishDbContext CreateDbContext(string[] args)
    {
        var configuration = new ConfigurationBuilder().AddEnvironmentVariables().Build();
        var options = new DbContextOptionsBuilder<KontorfishDbContext>();
        DatabaseRegistration.Configure(options, configuration.GetConnectionString(DatabaseRegistration.ConnectionStringName));
        return new KontorfishDbContext(options.Options);
    }
}
