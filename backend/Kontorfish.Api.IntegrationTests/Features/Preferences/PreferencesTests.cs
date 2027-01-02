using System.Text.Json;
using System.Text.Json.Nodes;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Preferences;

public sealed class PreferencesTests(SharedApp sharedApp)
{
    private static readonly Preferences Default = new("automatic", "automatic", "automatic", "automatic", "automatic", "automatic", "monday");
    private static readonly Preferences German = new("de", "pointComma", "after", "code", "dayMonthYearPoint", "Europe/Berlin", "saturday");

    [Fact]
    public async Task Have_their_defaults_until_the_User_saves_others_and_can_go_back()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        Assert.Equal(Default, await ReadAsync(browser, ct));

        foreach (var preferences in (Preferences[])
            [
                German,
                new("en", "commaPoint", "before", "symbol", "monthDayYearSlash", "America/New_York", "sunday"),
                new("en", "spaceComma", "after", "symbol", "dayMonthYearSlash", "UTC", "tuesday"),
                new("automatic", "apostrophePoint", "before", "code", "yearMonthDay", "Asia/Kolkata", "wednesday"),
                Default,
            ])
        {
            await SaveAsync(browser, preferences, ct);

            Assert.Equal(preferences, await ReadAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Start_the_week_on_any_day_but_never_automatically()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);

        foreach (var day in (string[])["tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "monday"])
        {
            await SaveAsync(browser, Default with { FirstDayOfWeek = day }, ct);

            Assert.Equal(Default with { FirstDayOfWeek = day }, await ReadAsync(browser, ct));
        }

        using var response = await PutAsync(browser, Default with { FirstDayOfWeek = "automatic" }, ct);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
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
            await SaveAsync(browser, German, ct);
            Assert.Equal(German, await ReadAsync(secondBrowser, ct));
            Assert.Equal(Default, await ReadAsync(other, ct));

            var others = new Preferences("en", "commaPoint", "before", "symbol", "monthDayYearSlash", "America/New_York", "sunday");
            await SaveAsync(other, others, ct);
            Assert.Equal(German, await ReadAsync(browser, ct));
            Assert.Equal(others, await ReadAsync(other, ct));
        }
    }

    [Fact]
    public async Task Unknown_and_missing_values_are_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        await SaveAsync(browser, German, ct);

        foreach (var name in (string[])["language", "numberFormat", "currencyPosition", "currencyDisplay", "dateFormat", "firstDayOfWeek"])
        {
            foreach (var value in (JsonNode?[])["fr", 1, null])
            {
                var preferences = JsonSerializer.SerializeToNode(Default, JsonSerializerOptions.Web)!.AsObject();
                preferences[name] = value;
                await AssertRejectedAsync(preferences);
            }

            await AssertRejectedAsync(Without(name));
        }

        await AssertRejectedAsync(Without("timeZone"));

        Assert.Equal(German, await ReadAsync(browser, ct));

        static JsonObject Without(string name)
        {
            var incomplete = JsonSerializer.SerializeToNode(Default, JsonSerializerOptions.Web)!.AsObject();
            incomplete.Remove(name);
            return incomplete;
        }

        async Task AssertRejectedAsync(JsonObject preferences)
        {
            using var response = await PutAsync(browser, preferences, ct);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
    }

    [Fact]
    public async Task A_time_zone_without_a_known_IANA_name_is_rejected_and_nothing_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        await SaveAsync(browser, German, ct);

        foreach (var timeZone in (string?[])["Mars/Olympus_Mons", "Europe/Rome (UTC+1)", "+01:00", "Automatic", "", null])
        {
            using var response = await PutAsync(browser, Default with { TimeZone = timeZone! }, ct);

            Assert.Equal(["#/timeZone timeZone.unknown {}"], await InputErrors.ReadAsync(response, ct));
        }

        Assert.Equal(German, await ReadAsync(browser, ct));
    }

    [Fact]
    public async Task The_first_ones_can_be_saved_by_several_browsers_at_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);

        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => PutAsync(browser, German, ct)));

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
        Assert.Equal(German, await ReadAsync(browser, ct));
    }

    private static Task<HttpResponseMessage> PutAsync(HttpClient browser, object preferences, CancellationToken ct) =>
        browser.PutAsJsonAsync("/api/preferences", preferences, ct);

    private static async Task SaveAsync(HttpClient browser, Preferences preferences, CancellationToken ct)
    {
        using var response = await PutAsync(browser, preferences, ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static async Task<Preferences?> ReadAsync(HttpClient browser, CancellationToken ct)
    {
        using var response = await browser.GetAsync(new Uri("/api/preferences", UriKind.Relative), ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<Preferences>(ct);
    }

    private sealed record Preferences(
        string Language, string NumberFormat, string CurrencyPosition, string CurrencyDisplay, string DateFormat, string TimeZone,
        string FirstDayOfWeek);
}
