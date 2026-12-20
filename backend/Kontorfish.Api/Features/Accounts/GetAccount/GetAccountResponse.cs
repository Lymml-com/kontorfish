using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.GetAccount;

public sealed record GetAccountResponse(Guid Id, string Name, AccountType Type, string Currency);
