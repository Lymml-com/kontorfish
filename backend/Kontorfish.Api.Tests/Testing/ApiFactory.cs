using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Web;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Testing;

/// <summary>
/// Runs the API's real Program.cs in memory. Without a <see cref="FakePostgres"/> its database is unreachable.
/// <see cref="IEndpoint"/> only names the API's assembly: the worker has a <c>Program</c> too.
/// </summary>
internal sealed class ApiFactory(
    FakePostgres? postgres = null,
    string environment = "Production",
    Dictionary<string, string>? settings = null,
    Action<IServiceCollection>? configureServices = null) : WebApplicationFactory<IEndpoint>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(environment);

        // Set explicitly, so environment variables on the machine can't change the tests.
        builder.UseSetting($"ConnectionStrings:{DatabaseRegistration.ConnectionStringName}", FakePostgres.UnreachableConnectionString);
        builder.UseSetting(SsrForwarding.SsrUrlKey, "");
        builder.UseSetting("OTEL_EXPORTER_OTLP_ENDPOINT", "");
        builder.UseSetting("Logging:Console:LogLevel:Default", "None");
        foreach (var (key, value) in settings ?? [])
        {
            builder.UseSetting(key, value);
        }

        builder.ConfigureServices(services =>
        {
            services.Configure<KeyManagementOptions>(options => options.XmlRepository = new InMemoryKeys());
            if (postgres is not null)
            {
                services.ConfigureDbContext<KontorfishDbContext>(options => options.AddInterceptors(postgres));
            }

            configureServices?.Invoke(services);
        });
    }
}
