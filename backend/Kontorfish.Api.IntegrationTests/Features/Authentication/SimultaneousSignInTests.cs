using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

/// <summary>Sign-ins that arrive together count like sign-ins one after another.</summary>
public sealed class SimultaneousSignInTests
{
    private const string WrongPassword = "wrong horse battery staple";

    [Fact]
    public async Task Five_simultaneous_failures_on_two_APIs_lock_sign_in()
    {
        var ct = TestContext.Current.CancellationToken;
        using var otherApi = new OtherApi();
        await using var app = await FirstUser.StartAppAsync(otherApi.AddTo, ct);
        await KontorfishApp.WaitForHealthyAsync(app, OtherApi.Name, ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        using var otherBrowser = KontorfishApp.CreateBrowser(app, OtherApi.Name);

        var failures = await Task.WhenAll(Enumerable.Range(1, 5).Select(i =>
            FirstUser.PostSignInAsync(i % 2 == 0 ? browser : otherBrowser, FirstUser.Email, WrongPassword, ct)));
        Assert.All(failures, response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));

        using var rightPassword = await FirstUser.PostSignInAsync(browser, FirstUser.Email, FirstUser.Password, ct);
        Assert.Equal(HttpStatusCode.Unauthorized, rightPassword.StatusCode);
    }

    [Fact]
    public async Task Simultaneous_sign_ins_with_the_right_password_all_succeed_after_a_failure()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await FirstUser.StartAppAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        using var failure = await FirstUser.PostSignInAsync(browser, FirstUser.Email, WrongPassword, ct);
        Assert.Equal(HttpStatusCode.Unauthorized, failure.StatusCode);

        var signIns = await Task.WhenAll(Enumerable.Range(1, 10)
            .Select(_ => FirstUser.PostSignInAsync(browser, FirstUser.Email, FirstUser.Password, ct)));

        Assert.All(signIns, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
    }

    [Fact]
    public async Task Five_simultaneous_wrong_two_factor_codes_lock_sign_in()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await FirstUser.StartAppAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        var sharedKey = (await PostTwoFactorAsync(new { })).GetProperty("sharedKey").GetString()!;
        var enabled = await PostTwoFactorAsync(new { enable = true, twoFactorCode = CurrentCode(sharedKey) });
        Assert.True(enabled.GetProperty("isTwoFactorEnabled").GetBoolean());

        using var rightCode = await PostCodeAsync(CurrentCode(sharedKey));
        Assert.Equal(HttpStatusCode.OK, rightCode.StatusCode);

        var failures = await Task.WhenAll(Enumerable.Range(1, 5).Select(_ => PostCodeAsync("wrong")));
        Assert.All(failures, response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));

        using var rightCodeTooLate = await PostCodeAsync(CurrentCode(sharedKey));
        Assert.Equal(HttpStatusCode.Unauthorized, rightCodeTooLate.StatusCode);

        async Task<JsonElement> PostTwoFactorAsync(object body)
        {
            using var response = await browser.PostAsJsonAsync("/api/manage/2fa", body, ct);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        }

        // Always as a new browser: one that has sent a right code isn't asked again.
        async Task<HttpResponseMessage> PostCodeAsync(string twoFactorCode)
        {
            using var newBrowser = KontorfishApp.CreateBrowser(app);
            return await newBrowser.PostAsJsonAsync(
                "/api/login?useCookies=true", new { email = FirstUser.Email, password = FirstUser.Password, twoFactorCode }, ct);
        }
    }

    /// <summary>What an authenticator app shows (RFC 6238) for a key in Base32.</summary>
    private static string CurrentCode(string sharedKey)
    {
        var bits = string.Concat(sharedKey.Select(c =>
            "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".IndexOf(c, StringComparison.Ordinal).ToString("b5", CultureInfo.InvariantCulture)));
        var key = bits.Chunk(8).Where(b => b.Length == 8).Select(b => Convert.ToByte(new string(b), 2)).ToArray();
        var step = new byte[8];
        BinaryPrimitives.WriteInt64BigEndian(step, DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30);
#pragma warning disable CA5350 // Authenticator apps use SHA-1.
        var hash = HMACSHA1.HashData(key, step);
#pragma warning restore CA5350
        var number = BinaryPrimitives.ReadInt32BigEndian(hash.AsSpan(hash[^1] & 0xF)) & int.MaxValue;
        return (number % 1_000_000).ToString("D6", CultureInfo.InvariantCulture);
    }
}
