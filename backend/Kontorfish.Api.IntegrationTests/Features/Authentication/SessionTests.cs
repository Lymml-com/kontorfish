using System.Text.Json;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SessionTests
{
    [Fact]
    public async Task Another_API_on_the_same_database_accepts_the_session()
    {
        var ct = TestContext.Current.CancellationToken;
        using var otherApi = new OtherApi();
        await using var app = await FirstUser.StartAppAsync(otherApi.AddTo, ct);
        await KontorfishApp.WaitForHealthyAsync(app, OtherApi.Name, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        var session = (await FirstUser.SignInAsync(browser, ct)).Split(';')[0];

        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri("/api/manage/info", UriKind.Relative));
        request.Headers.Add("Cookie", session);
        using var otherBrowser = KontorfishApp.CreateBrowser(app, OtherApi.Name);
        using var response = await otherBrowser.SendAsync(request, ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var signedInUser = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        Assert.Equal(FirstUser.Email, signedInUser.GetProperty("email").GetString());
    }

    [Fact]
    public async Task APIs_that_start_at_the_same_time_create_one_key()
    {
        var ct = TestContext.Current.CancellationToken;
        using var otherApi = new OtherApi();
        string[] apis = [KontorfishResources.Api, OtherApi.Name];
        await using var app = await KontorfishApp.StartAsync(
            builder =>
            {
                otherApi.AddTo(builder);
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
}
