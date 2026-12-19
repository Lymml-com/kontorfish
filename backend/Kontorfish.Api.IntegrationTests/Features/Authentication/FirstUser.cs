namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

/// <summary>The User these tests sign up, and the requests that do it and sign them in.</summary>
internal static class FirstUser
{
    public const string Email = "first@example.com";
    public const string Password = "correct horse battery staple";

    /// <summary>A new instance on which the first User has signed up.</summary>
    public static Task<DistributedApplication> StartAppAsync(CancellationToken ct) => StartAppAsync(_ => { }, ct);

    public static async Task<DistributedApplication> StartAppAsync(Action<IDistributedApplicationBuilder> configure, CancellationToken ct)
    {
        var app = await KontorfishApp.StartHealthyAsync(configure, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        using var signUp = await PostSignUpAsync(browser, Email, Password, ct);
        signUp.EnsureSuccessStatusCode();
        return app;
    }

    /// <summary>Signs the User in and returns the <c>Set-Cookie</c> header with the session.</summary>
    public static async Task<string> SignInAsync(HttpClient browser, CancellationToken ct)
    {
        using var response = await PostSignInAsync(browser, Email, Password, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return Assert.Single(response.Headers.GetValues("Set-Cookie"));
    }

    public static Task<HttpResponseMessage> PostSignUpAsync(HttpClient browser, string email, string password, CancellationToken ct) =>
        browser.PostAsJsonAsync("/api/register", new { email, password }, ct);

    public static Task<HttpResponseMessage> PostSignInAsync(HttpClient browser, string email, string password, CancellationToken ct) =>
        browser.PostAsJsonAsync("/api/login?useCookies=true", new { email, password }, ct);
}
