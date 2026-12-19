namespace Kontorfish.Api.Features.Authentication.GetUserExists;

/// <summary>Anyone may ask this before signing in, so it must not say more about the instance's Users.</summary>
/// <param name="UserExists">Stays true once the first User has signed up, even if every User is deleted later.</param>
public sealed record GetUserExistsResponse(bool UserExists);
