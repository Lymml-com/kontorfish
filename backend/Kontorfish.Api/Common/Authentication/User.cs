using Microsoft.AspNetCore.Identity;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>A person who can sign in. The user name is always the email address.</summary>
public sealed class User : IdentityUser<Guid>
{
    public bool IsAdmin { get; set; }
}
