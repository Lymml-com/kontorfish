namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

public sealed class RequireSignInTests
{
    [Fact]
    public async Task The_API_answers_401_instead_of_a_redirect_until_the_User_signs_in()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartHealthyAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        var user = new { email = "first@example.com", password = "abcdefghijklmno" };
        using var signUp = await browser.PostAsJsonAsync("/api/register", user, ct);
        Assert.Equal(HttpStatusCode.OK, signUp.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, await GetStatusAsync("/api/manage/info"));
        Assert.Equal(HttpStatusCode.Unauthorized, await GetStatusAsync("/api/does/not/exist"));
        Assert.Equal(HttpStatusCode.OK, await GetStatusAsync("/api/health"));

        using var signIn = await browser.PostAsJsonAsync("/api/login?useCookies=true", user, ct);
        Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);

        Assert.Equal(HttpStatusCode.OK, await GetStatusAsync("/api/manage/info"));
        Assert.Equal(HttpStatusCode.NotFound, await GetStatusAsync("/api/does/not/exist"));

        async Task<HttpStatusCode> GetStatusAsync(string path)
        {
            using var response = await browser.GetAsync(new Uri(path, UriKind.Relative), ct);
            return response.StatusCode;
        }
    }
}
