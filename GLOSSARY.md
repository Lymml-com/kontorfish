# Kontorfish

Kontorfish is a self-hostable app for getting your personal finances in order. These are the terms its code, issues and docs use.

## Language

**User**:
A person who can sign in to a Kontorfish instance.
_Avoid_: User account, account, member

**Admin**:
A User who manages the instance's Users. Being an Admin gives no access to other Users' Workspaces.
_Avoid_: Owner, superuser

**Workspace**:
A separate set of finances, such as personal or business. A User can have several, and several Users can share one.
_Avoid_: Account, profile, household

**Account**:
Anything with a balance of its own in one currency, such as a checking account, a credit card or cash. A card that spends directly from another Account, such as a debit card, is not an Account. Every Account belongs to exactly one Workspace.
_Avoid_: Identity, wallet

**Opening transaction**:
The transaction that brings an Account to its starting balance: what it held at the start of the day the User began tracking it. An Account that started at zero has none.
_Avoid_: Initial transaction, first transaction

**Archived**:
Said of an Account its User has put away: it is no longer among the Accounts in use, but it keeps its data and can be restored.
_Avoid_: Deleted, closed, inactive
