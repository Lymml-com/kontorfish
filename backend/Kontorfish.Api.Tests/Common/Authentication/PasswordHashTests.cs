using System.Buffers.Binary;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Common.Authentication;

public sealed class PasswordHashTests
{
    private const uint HmacSha512 = 2;

    [Fact]
    public async Task Passwords_are_hashed_with_PBKDF2_HMAC_SHA512_and_at_least_220000_iterations()
    {
        await using var api = new ApiFactory();
        await using var scope = api.Services.CreateAsyncScope();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();

        var hash = Convert.FromBase64String(hasher.HashPassword(new User(), "abcdefghijklmno"));

        // Identity's version 3 format: 0x01 (PBKDF2), then the PRF and the iterations as big-endian UInt32s.
        Assert.Equal(0x01, hash[0]);
        Assert.Equal(HmacSha512, BinaryPrimitives.ReadUInt32BigEndian(hash.AsSpan(1)));
        Assert.InRange(BinaryPrimitives.ReadUInt32BigEndian(hash.AsSpan(5)), 220_000u, uint.MaxValue);
    }
}
