using Kontorfish.Api.Tests.Testing;
using Microsoft.Net.Http.Headers;

namespace Kontorfish.Api.Tests.Common.Authentication;

public sealed class SessionRenewalTests
{
    [Fact]
    public async Task Using_a_session_after_half_its_30_days_renews_it_for_another_30()
    {
        var now = DateTimeOffset.UtcNow;
        await using var api = new ApiFactory(configureServices: Session.AcceptEvery);
        using var http = api.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri("/api/any", UriKind.Relative));
        request.Headers.Add("Cookie", Session.Cookie(api, issued: now.AddDays(-16), expires: now.AddDays(14)));

        using var response = await http.SendAsync(request, TestContext.Current.CancellationToken);

        var cookie = SetCookieHeaderValue.Parse(Assert.Single(response.Headers.GetValues("Set-Cookie")));
        Assert.NotNull(cookie.Expires);
        Assert.Equal(now.AddDays(30), cookie.Expires.Value, TimeSpan.FromMinutes(1));
    }
}
