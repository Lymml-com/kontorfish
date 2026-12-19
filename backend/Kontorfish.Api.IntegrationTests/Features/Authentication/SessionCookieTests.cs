namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SessionCookieTests(SharedApp sharedApp)
{
    [Fact]
    public async Task The_cookie_is_Secure_only_over_HTTPS_and_always_HttpOnly_and_SameSite_Lax()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);

        using var overHttp = KontorfishApp.CreateBrowser(app);
        var plainCookie = await GetCookieAsync(overHttp);
        Assert.DoesNotContain("secure", plainCookie);
        Assert.Contains("httponly", plainCookie);
        Assert.Contains("samesite=lax", plainCookie);

        using var behindHttpsProxy = KontorfishApp.CreateBrowser(app);
        behindHttpsProxy.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        var secureCookie = await GetCookieAsync(behindHttpsProxy);
        Assert.Contains("secure", secureCookie);
        Assert.Contains("httponly", secureCookie);
        Assert.Contains("samesite=lax", secureCookie);

        async Task<string[]> GetCookieAsync(HttpClient browser) => (await FirstUser.SignInAsync(browser, ct)).Split("; ");
    }
}
