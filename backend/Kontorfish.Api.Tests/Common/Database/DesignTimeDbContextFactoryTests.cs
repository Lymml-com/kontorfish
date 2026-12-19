using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Common.Database;

/// <summary>Not parallel with any other test: environment variables belong to the whole process.</summary>
[CollectionDefinition(nameof(DesignTimeDbContextFactoryTests), DisableParallelization = true)]
[Collection(nameof(DesignTimeDbContextFactoryTests))]
public sealed class DesignTimeDbContextFactoryTests
{
    private const string Variable = "ConnectionStrings__kontorfish";

    [Theory]
    [InlineData("Host=db.example;Database=finance", "Host=db.example;Database=finance")]
    [InlineData(null, null)] // `dotnet ef` works without a database; the bundle gets one from --connection.
    public void Takes_the_connection_string_from_the_environment(string? value, string? expected)
    {
        var original = Environment.GetEnvironmentVariable(Variable);
        Environment.SetEnvironmentVariable(Variable, value);
        try
        {
            using var db = new DesignTimeDbContextFactory().CreateDbContext([]);

            Assert.Equal(expected, db.Database.GetConnectionString());
        }
        finally
        {
            Environment.SetEnvironmentVariable(Variable, original);
        }
    }
}
