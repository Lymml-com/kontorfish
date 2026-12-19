using System.Text.Json;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SessionTests
{
    private const string OtherApi = "other-api";

    [Fact]
    public async Task Another_API_on_the_same_database_accepts_the_session()
    {
        var ct = TestContext.Current.CancellationToken;
        var otherApiFiles = Directory.CreateTempSubdirectory();
        try
        {
            await using var app = await KontorfishApp.StartHealthyAsync(builder => AddOtherApi(builder, otherApiFiles.FullName), ct);
            await KontorfishApp.WaitForHealthyAsync(app, OtherApi, ct);
            var credentials = new { email = "first@example.com", password = "correct horse battery staple" };
            using var browser = KontorfishApp.CreateBrowser(app);
            using var signUp = await browser.PostAsJsonAsync("/api/register", credentials, ct);
            using var signIn = await browser.PostAsJsonAsync("/api/login?useCookies=true", credentials, ct);
            var session = Assert.Single(signIn.Headers.GetValues("Set-Cookie")).Split(';')[0];

            using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(app.GetEndpoint(OtherApi, "http"), "/api/manage/info"));
            request.Headers.Add("Cookie", session);
            using var otherBrowser = new HttpClient();
            using var response = await otherBrowser.SendAsync(request, ct);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var signedInUser = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            Assert.Equal(credentials.email, signedInUser.GetProperty("email").GetString());
        }
        finally
        {
            otherApiFiles.Delete(recursive: true);
        }
    }

    [Fact]
    public async Task APIs_that_start_at_the_same_time_create_one_key()
    {
        var ct = TestContext.Current.CancellationToken;
        var otherApiFiles = Directory.CreateTempSubdirectory();
        string[] apis = [KontorfishResources.Api, OtherApi];
        try
        {
            await using var app = await KontorfishApp.StartAsync(
                builder =>
                {
                    AddOtherApi(builder, otherApiFiles.FullName);
                    foreach (var api in builder.Resources.Where(r => apis.Contains(r.Name)))
                    {
                        builder.CreateResourceBuilder(api).WithExplicitStart();
                    }
                },
                ct);
            await app.ResourceNotifications.WaitForResourceAsync(KontorfishResources.Migrations, KnownResourceStates.Finished, ct)
                .WaitAsync(TimeSpan.FromMinutes(3), ct);
            await using var connection = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));
            await connection.OpenAsync(ct);

            // While the table is locked, neither API can finish looking for a key, so both do so at the same time.
            await using (var transaction = await connection.BeginTransactionAsync(ct))
            {
                await ExecuteScalarAsync(connection, """LOCK TABLE "DataProtectionKeys" """, ct);
                await Task.WhenAll(apis.Select(api => app.ResourceCommands.ExecuteCommandAsync(api, KnownResourceCommands.StartCommand, ct)));
                await WaitForTwoWaitingConnectionsAsync(connection, ct);
            }

            await Task.WhenAll(apis.Select(api => KontorfishApp.WaitForHealthyAsync(app, api, ct)));

            // With two keys, one API would reject the other's sessions, but not in its first two minutes:
            // until then, Data Protection looks for unknown keys. So this counts them instead.
            Assert.Equal(1L, await ExecuteScalarAsync(connection, """SELECT count(*) FROM "DataProtectionKeys" """, ct));
        }
        finally
        {
            otherApiFiles.Delete(recursive: true);
        }
    }

    private static async Task WaitForTwoWaitingConnectionsAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMinutes(1));
        while (await ExecuteScalarAsync(connection, "SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted", timeout.Token) is not 2L)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(200), timeout.Token);
        }
    }

    private static async Task<object?> ExecuteScalarAsync(NpgsqlConnection connection, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        return await command.ExecuteScalarAsync(ct);
    }

    // Shares nothing with the first API but the database, like a second or a recreated container: by default
    // Data Protection keeps its keys below LOCALAPPDATA and ties them to the content root.
    private static void AddOtherApi(IDistributedApplicationBuilder builder, string files)
    {
        var database = builder.CreateResourceBuilder(
            builder.Resources.OfType<IResourceWithConnectionString>().Single(r => r.Name == KontorfishResources.Database));
        var migrations = builder.CreateResourceBuilder(builder.Resources.Single(r => r.Name == KontorfishResources.Migrations));
        // Not AddDotnetProject: Aspire builds a project once per call, and fails when a test adds the second one.
        builder.AddExecutable(OtherApi, "dotnet", $"{builder.AppHostDirectory}/..", "run", "--no-build", "--no-launch-profile", "--project", "Kontorfish.Api")
            .WithHttpEndpoint(env: "ASPNETCORE_HTTP_PORTS")
            .WithReference(database)
            .WithEnvironment("LOCALAPPDATA", files)
            .WithEnvironment("ASPNETCORE_CONTENTROOT", files)
            .WaitForCompletion(migrations)
            .WithHttpHealthCheck("/api/health");
    }
}
