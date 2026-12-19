using System.Net;
using Kontorfish.Api.Common.Web;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Common.Web;

public sealed class SsrForwardingTests
{
    [Fact]
    public async Task Forwards_a_page_request_to_the_SSR_server_with_the_browsers_host()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var ssr = await StubServer.StartAsync("rendered page", ct);
        await using var api = CreateApiForwardingTo(ssr);
        using var http = api.CreateClient();
        http.BaseAddress = new Uri("http://finance.example");

        var page = await http.GetStringAsync(new Uri("/accounts/1?tab=all", UriKind.Relative), ct);

        Assert.Equal("rendered page", page);
        Assert.Equal(("http", "finance.example", "/accounts/1?tab=all"), Assert.Single(ssr.Requests));
    }

    [Fact]
    public async Task Answers_unknown_api_paths_itself_with_404_or_without_a_session_401()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var ssr = await StubServer.StartAsync("rendered page", ct);
        await using var api = CreateApiForwardingTo(ssr);
        using var http = api.CreateClient();

        var unknown = new Uri("/api/does/not/exist", UriKind.Relative);

        using var signedOut = await http.GetAsync(unknown, ct);
        http.DefaultRequestHeaders.Add("Cookie", Session.Cookie(api, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1)));
        using var signedIn = await http.GetAsync(unknown, ct);

        Assert.Equal(HttpStatusCode.Unauthorized, signedOut.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, signedIn.StatusCode);
        Assert.Empty(ssr.Requests);
    }

    [Fact]
    public async Task Does_not_serve_pages_when_no_SSR_server_is_configured()
    {
        await using var api = new ApiFactory();
        using var http = api.CreateClient();

        using var response = await http.GetAsync(new Uri("/accounts", UriKind.Relative), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static ApiFactory CreateApiForwardingTo(StubServer ssr) =>
        new(settings: new() { [SsrForwarding.SsrUrlKey] = ssr.Url }, configureServices: Session.AcceptEvery);
}
