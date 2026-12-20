using System.Globalization;
using System.Text.Json;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SignUpTests(SharedApp sharedApp)
{
    private const string LowercasePassword = "abcdefghijklmno";

    [Fact]
    public async Task The_first_sign_up_creates_an_Admin_who_can_sign_in_and_then_sign_up_is_closed()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        Assert.Equal("""{"userExists":false}""", await GetUserExistsAsync(browser, ct));

        using var signUp = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, LowercasePassword, ct);
        Assert.Equal(HttpStatusCode.OK, signUp.StatusCode);

        using var signIn = await FirstUser.PostSignInAsync(browser, FirstUser.Email, LowercasePassword, ct);
        Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);
        AssertLastsThirtyDays(Assert.Single(signIn.Headers.GetValues("Set-Cookie")));
        var signedInUser = await browser.GetFromJsonAsync<JsonElement>("/api/manage/info", ct);
        Assert.Equal(FirstUser.Email, signedInUser.GetProperty("email").GetString());

        using var stranger = KontorfishApp.CreateBrowser(app);
        using var secondSignUp = await FirstUser.PostSignUpAsync(stranger, "second@example.com", LowercasePassword, ct);
        Assert.Equal(HttpStatusCode.Forbidden, secondSignUp.StatusCode);
        Assert.Equal("""{"userExists":true}""", await GetUserExistsAsync(stranger, ct));
        Assert.Equal([(FirstUser.Email, true)], await GetUsersAsync(app, ct));
    }

    [Fact]
    public async Task Sign_up_stays_closed_after_every_User_is_deleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        await using (var connection = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct)))
        {
            await connection.OpenAsync(ct);
            await using var delete = new NpgsqlCommand("""DELETE FROM "AspNetUsers" """, connection);
            Assert.Equal(1, await delete.ExecuteNonQueryAsync(ct));
        }

        using var stranger = KontorfishApp.CreateBrowser(app);
        Assert.Equal("""{"userExists":true}""", await GetUserExistsAsync(stranger, ct));
        using var signUp = await FirstUser.PostSignUpAsync(stranger, "second@example.com", LowercasePassword, ct);
        Assert.Equal(HttpStatusCode.Forbidden, signUp.StatusCode);
        Assert.Empty(await GetUsersAsync(app, ct));
    }

    [Fact]
    public async Task Simultaneous_sign_ups_create_exactly_one_User()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);

        var signUps = await Task.WhenAll(Enumerable.Range(1, 10)
            .Select(i => FirstUser.PostSignUpAsync(browser, $"user{i}@example.com", LowercasePassword, ct)));

        Assert.Single(signUps, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Equal(9, signUps.Count(response => response.StatusCode == HttpStatusCode.Forbidden));
        var user = Assert.Single(await GetUsersAsync(app, ct));
        Assert.True(user.IsAdmin);
    }

    [Fact]
    public async Task Passwords_have_15_to_128_characters_of_any_kind()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);

        using var tooShort = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, new string('a', 14), ct);
        Assert.Equal(["""#/password PasswordTooShort {"min":15}"""], await InputErrors.ReadAsync(tooShort, ct));

        using var empty = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, "", ct);
        Assert.Equal(["""#/password PasswordTooShort {"min":15}"""], await InputErrors.ReadAsync(empty, ct));

        using var tooLong = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, new string('a', 129), ct);
        Assert.Equal(["""#/password PasswordTooLong {"max":128}"""], await InputErrors.ReadAsync(tooLong, ct));
        Assert.Equal("""{"userExists":false}""", await GetUserExistsAsync(browser, ct));

        var longestWithSpaces = string.Concat(Enumerable.Repeat("a b ", 32));
        using var accepted = await FirstUser.PostSignUpAsync(browser, "jörg.o'neill@example.com", longestWithSpaces, ct);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    [Theory]
    [InlineData("")]
    [InlineData("first.example.com")]
    public async Task An_invalid_email_address_is_rejected(string email)
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);

        using var signUp = await FirstUser.PostSignUpAsync(browser, email, LowercasePassword, ct);

        Assert.Equal(["#/email InvalidEmail {}"], await InputErrors.ReadAsync(signUp, ct));
        Assert.Equal("""{"userExists":false}""", await GetUserExistsAsync(browser, ct));
    }

    [Fact]
    public async Task Email_addresses_have_at_most_256_characters()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        const string domain = "@example.com";

        using var tooLong = await FirstUser.PostSignUpAsync(
            browser, new string('a', 257 - domain.Length) + domain, LowercasePassword, ct);
        Assert.Equal(["""#/email EmailTooLong {"max":256}"""], await InputErrors.ReadAsync(tooLong, ct));
        Assert.Equal("""{"userExists":false}""", await GetUserExistsAsync(browser, ct));

        using var accepted = await FirstUser.PostSignUpAsync(
            browser, new string('a', 256 - domain.Length) + domain, LowercasePassword, ct);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    private static void AssertLastsThirtyDays(string setCookie)
    {
        var expires = setCookie.Split("; ").Single(part => part.StartsWith("expires=", StringComparison.Ordinal))["expires=".Length..];
        var lifetime = DateTimeOffset.Parse(expires, CultureInfo.InvariantCulture) - DateTimeOffset.UtcNow;
        Assert.InRange(lifetime, TimeSpan.FromDays(30) - TimeSpan.FromMinutes(5), TimeSpan.FromDays(30) + TimeSpan.FromMinutes(5));
    }

    private static Task<string> GetUserExistsAsync(HttpClient browser, CancellationToken ct) =>
        browser.GetStringAsync(new Uri("/api/users/exists", UriKind.Relative), ct);

    // No endpoint tells who is Admin yet, so this reads the database.
    private static async Task<List<(string Email, bool IsAdmin)>> GetUsersAsync(DistributedApplication app, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand("""SELECT "Email", "IsAdmin" FROM "AspNetUsers" """, connection);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var users = new List<(string, bool)>();
        while (await reader.ReadAsync(ct))
        {
            users.Add((reader.GetString(0), reader.GetBoolean(1)));
        }

        return users;
    }
}
