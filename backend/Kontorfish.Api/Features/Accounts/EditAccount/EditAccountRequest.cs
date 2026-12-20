using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

// Without JsonRequired, a missing type would become the first one.
public sealed record EditAccountRequest(string Name, [property: JsonRequired] AccountType Type);
