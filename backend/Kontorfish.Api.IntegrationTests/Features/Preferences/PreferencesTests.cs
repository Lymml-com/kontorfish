using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Preferences;

public sealed class PreferencesTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Are_automatic_until_the_User_saves_others_and_can_go_back()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        Assert.Equal("automatic", await ReadLanguageAsync(browser, ct));

        foreach (var language in (string[])["de", "en", "automatic"])
        {
            using var response = await PutAsync(browser, new { language }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            Assert.Equal(language, await ReadLanguageAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Apply_to_every_session_of_the_User_and_to_nobody_else()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        using var secondBrowser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(secondBrowser, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (other)
        {
            await SaveLanguageAsync(browser, "de", ct);
            Assert.Equal("de", await ReadLanguageAsync(secondBrowser, ct));
            Assert.Equal("automatic", await ReadLanguageAsync(other, ct));

            await SaveLanguageAsync(other, "en", ct);
            Assert.Equal("de", await ReadLanguageAsync(browser, ct));
            Assert.Equal("en", await ReadLanguageAsync(other, ct));
        }
    }

    [Fact]
    public async Task Unknown_and_missing_values_are_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        await SaveLanguageAsync(browser, "de", ct);

        foreach (var preferences in (object[])[new { language = "fr" }, new { language = 1 }, new { language = (string?)null }, new { }])
        {
            using var response = await PutAsync(browser, preferences, ct);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        Assert.Equal("de", await ReadLanguageAsync(browser, ct));
    }

    [Fact]
    public async Task The_first_ones_can_be_saved_by_several_browsers_at_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);

        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => PutAsync(browser, new { language = "de" }, ct)));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
        Assert.Equal("de", await ReadLanguageAsync(browser, ct));
    }

    private static Task<HttpResponseMessage> PutAsync(HttpClient browser, object preferences, CancellationToken ct) =>
        browser.PutAsJsonAsync("/api/preferences", preferences, ct);

    private static async Task SaveLanguageAsync(HttpClient browser, string language, CancellationToken ct)
    {
        using var response = await PutAsync(browser, new { language }, ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static async Task<string?> ReadLanguageAsync(HttpClient browser, CancellationToken ct)
    {
        using var response = await browser.GetAsync(new Uri("/api/preferences", UriKind.Relative), ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var preferences = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        return preferences.GetProperty("language").GetString();
    }
}
