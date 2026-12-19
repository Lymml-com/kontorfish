using System.Text;
using System.Text.Json;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SignInAndOutTests(SharedApp sharedApp)
{
    private const string WrongPassword = "wrong horse battery staple";

    [Fact]
    public async Task Five_failures_lock_sign_in_for_five_minutes_without_revealing_that_the_address_exists()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        var unknownAddress = await FailToSignInAsync(browser, "unknown@example.com", FirstUser.Password, ct);

        for (var failure = 1; failure <= 4; failure++)
        {
            Assert.Equal(unknownAddress, await FailToSignInAsync(browser, FirstUser.Email, WrongPassword, ct));
        }

        // Four failures don't lock yet, and a success starts the count again.
        await FirstUser.SignInAsync(browser, ct);
        for (var failure = 1; failure <= 5; failure++)
        {
            Assert.Equal(unknownAddress, await FailToSignInAsync(browser, FirstUser.Email, WrongPassword, ct));
        }

        Assert.Equal(unknownAddress, await FailToSignInAsync(browser, FirstUser.Email, FirstUser.Password, ct));

        // Moves the clock by changing the database, because the API runs in its own process.
        await PassTimeAsync(app, TimeSpan.FromMinutes(4.5), ct);
        Assert.Equal(unknownAddress, await FailToSignInAsync(browser, FirstUser.Email, FirstUser.Password, ct));
        await PassTimeAsync(app, TimeSpan.FromMinutes(0.5), ct);
        await FirstUser.SignInAsync(browser, ct);
    }

    [Fact]
    public async Task Signing_out_ends_the_session_in_this_browser_only()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        using var otherBrowser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        await FirstUser.SignInAsync(otherBrowser, ct);

        using var signOut = await browser.PostAsJsonAsync("/api/sign-out", new { }, ct);

        Assert.Equal(HttpStatusCode.NoContent, signOut.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await GetSignedInUserStatusAsync(browser, ct));
        Assert.Equal(HttpStatusCode.OK, await GetSignedInUserStatusAsync(otherBrowser, ct));
    }

    [Fact]
    public async Task Another_site_cannot_sign_a_User_out()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);

        // What a page elsewhere can send without a CORS preflight: a form, plain text or nothing.
        HttpContent?[] bodies = [new FormUrlEncodedContent([]), new StringContent("{}", Encoding.UTF8, "text/plain"), null];
        foreach (var body in bodies)
        {
            using var response = await browser.PostAsync(new Uri("/api/sign-out", UriKind.Relative), body, ct);
            Assert.InRange((int)response.StatusCode, 400, 499);
            Assert.False(response.Headers.Contains("Set-Cookie"));
        }

        Assert.Equal(HttpStatusCode.OK, await GetSignedInUserStatusAsync(browser, ct));

        // The session cookie is SameSite, so it is missing. The answer must not delete it either.
        using var withoutCookie = KontorfishApp.CreateBrowser(app);
        using var signOut = await withoutCookie.PostAsJsonAsync("/api/sign-out", new { }, ct);
        Assert.Equal(HttpStatusCode.Unauthorized, signOut.StatusCode);
        Assert.False(signOut.Headers.Contains("Set-Cookie"));
    }

    /// <summary>Returns what the API says about the failure, without the trace ID, which always differs.</summary>
    private static async Task<string> FailToSignInAsync(HttpClient browser, string email, string password, CancellationToken ct)
    {
        using var response = await FirstUser.PostSignInAsync(browser, email, password, ct);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<Dictionary<string, JsonElement>>(ct);
        return string.Join(", ", problem!.Where(member => member.Key != "traceId"));
    }

    private static async Task<HttpStatusCode> GetSignedInUserStatusAsync(HttpClient browser, CancellationToken ct)
    {
        using var response = await browser.GetAsync(new Uri("/api/manage/info", UriKind.Relative), ct);
        return response.StatusCode;
    }

    private static async Task PassTimeAsync(DistributedApplication app, TimeSpan time, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand("""UPDATE "AspNetUsers" SET "LockoutEnd" = "LockoutEnd" - $1""", connection);
        command.Parameters.Add(new NpgsqlParameter { Value = time });
        Assert.Equal(1, await command.ExecuteNonQueryAsync(ct));
    }
}
