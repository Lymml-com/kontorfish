using System.Net;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Kontorfish.Api.Tests.Common.Authentication;

public sealed class UnknownAddressTests
{
    [Fact]
    public async Task Signing_in_with_an_unknown_address_hashes_a_password_so_the_response_time_does_not_reveal_it()
    {
        var hasher = new CountingPasswordHasher();
        await using var api = new ApiFactory(new FakePostgres(), configureServices: services =>
            services.Replace(ServiceDescriptor.Singleton<IPasswordHasher<User>>(hasher)));
        using var http = api.CreateClient();

        using var response = await http.PostAsJsonAsync(
            "/api/login?useCookies=true",
            new { email = "unknown@example.com", password = "correct horse battery staple" },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(1, hasher.Count);
    }

    private sealed class CountingPasswordHasher : IPasswordHasher<User>
    {
        public int Count { get; private set; }

        public string HashPassword(User user, string password)
        {
            Count++;
            return "";
        }

        public PasswordVerificationResult VerifyHashedPassword(User user, string hashedPassword, string providedPassword)
        {
            Count++;
            return PasswordVerificationResult.Failed;
        }
    }
}
