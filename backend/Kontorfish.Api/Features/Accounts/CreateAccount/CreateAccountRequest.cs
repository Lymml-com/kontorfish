using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

// Without JsonRequired, a missing type would become the first one.
public sealed record CreateAccountRequest(
    string Name, [property: JsonRequired] AccountType Type, string Currency, StartingBalance? StartingBalance = null);
