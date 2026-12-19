namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class SessionCookieTests
{
    [Fact]
    public async Task The_cookie_is_Secure_only_over_HTTPS_and_always_HttpOnly_and_SameSite_Lax()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartHealthyAsync(ct);
        var user = new { email = "first@example.com", password = "abcdefghijklmno" };

        using var overHttp = KontorfishApp.CreateBrowser(app);
        using var signUp = await overHttp.PostAsJsonAsync("/api/register", user, ct);
        Assert.Equal(HttpStatusCode.OK, signUp.StatusCode);
        var plainCookie = await SignInAsync(overHttp);
        Assert.DoesNotContain("secure", plainCookie);
        Assert.Contains("httponly", plainCookie);
        Assert.Contains("samesite=lax", plainCookie);

        using var behindHttpsProxy = KontorfishApp.CreateBrowser(app);
        behindHttpsProxy.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        var secureCookie = await SignInAsync(behindHttpsProxy);
        Assert.Contains("secure", secureCookie);
        Assert.Contains("httponly", secureCookie);
        Assert.Contains("samesite=lax", secureCookie);

        async Task<string[]> SignInAsync(HttpClient browser)
        {
            using var signIn = await browser.PostAsJsonAsync("/api/login?useCookies=true", user, ct);
            Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);
            return Assert.Single(signIn.Headers.GetValues("Set-Cookie")).Split("; ");
        }
    }
}
