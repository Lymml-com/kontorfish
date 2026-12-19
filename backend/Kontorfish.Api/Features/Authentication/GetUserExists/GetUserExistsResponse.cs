namespace Kontorfish.Api.Features.Authentication.GetUserExists;

/// <summary>Anyone may ask this before signing in, so it must not say more about the instance's Users.</summary>
public sealed record GetUserExistsResponse(bool UserExists);
