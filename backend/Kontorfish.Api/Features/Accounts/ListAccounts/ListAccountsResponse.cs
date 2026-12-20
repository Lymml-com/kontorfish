using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

/// <param name="Accounts">Sorted by name, regardless of case.</param>
public sealed record ListAccountsResponse(IReadOnlyList<ListedAccount> Accounts);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Type">What kind of Account it is.</param>
/// <param name="Currency">ISO 4217 code.</param>
/// <param name="Balance">The sum of its transactions up to and including today, in the currency's minor unit.</param>
/// <param name="ProjectedBalance">The sum of all its transactions, or <c>null</c> if none is upcoming.</param>
public sealed record ListedAccount(
    Guid Id,
    string Name,
    AccountType Type,
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Balance,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? ProjectedBalance);
