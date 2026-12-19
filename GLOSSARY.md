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
A separate set of finances, such as personal or business. A User can have several.
_Avoid_: Account, profile, household

**Account**:
A place that holds money and has transactions in one currency, such as a checking account, a credit card or cash. It belongs to exactly one Workspace.
_Avoid_: Identity, wallet
