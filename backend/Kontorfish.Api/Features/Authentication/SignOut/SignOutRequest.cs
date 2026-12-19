namespace Kontorfish.Api.Features.Authentication.SignOut;

/// <summary>
/// Empty, but required as JSON: a page on another site can't send JSON without a CORS preflight, which the API
/// never allows. So only Kontorfish itself can sign its Users out.
/// </summary>
public sealed record SignOutRequest;
