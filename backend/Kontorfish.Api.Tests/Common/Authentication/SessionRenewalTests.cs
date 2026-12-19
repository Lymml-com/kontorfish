using System.Globalization;
using Kontorfish.Api.Tests.Testing;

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

        var setCookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        var expires = setCookie.Split("; ").Single(part => part.StartsWith("expires=", StringComparison.Ordinal))["expires=".Length..];
        Assert.Equal(now.AddDays(30), DateTimeOffset.Parse(expires, CultureInfo.InvariantCulture), TimeSpan.FromMinutes(1));
    }
}
