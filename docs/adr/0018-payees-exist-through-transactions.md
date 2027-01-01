# 18. Payees are records that exist only through transactions

- Status: accepted, amended by [ADR 0019](0019-recurring-transactions-can-make-transfers.md), [ADR 0020](0020-renaming-and-merging-payees.md), [ADR 0021](0021-the-api-refers-to-payees-by-id.md) and [ADR 0022](0022-the-unknown-payee-is-only-read.md)
- Date: 2026-12-27
- Amends: [ADR 0017](0017-transfers-are-linked-transactions.md) (typing an Account's name now makes a transfer)

## Context
A payee is only text on each transaction, so "Rewe" and "REWE" are two different ones, and nothing suggests the ones used before. Users should later be able to rename and merge payees and see what they sent to and received from each. ADR 0017 left payees as text for then.

## Decision
- **A payee is a record in a Workspace**, and transactions point to it. It has no balance and is not an Account. A transaction still has at most one other side: a payee or another Account.
- **A payee exists only while a transaction names it.** Naming a new one creates it, and it is deleted together with the last mention of it. Users can't create or delete one themselves.
- **Names are unique in the Workspace, ignoring case and surrounding spaces.** The database enforces it. Names that are only similar are different payees, which Kontorfish suggests but never combines by itself.
- **The API takes and returns names, not IDs.** The server finds or creates the payee.
- **Typing a name is the same as picking it.** In the web app, the name of another Account makes a transfer, and that of an existing payee uses it. The form shows which of them it is before anything is saved. If an Account and a payee have the same name, typing it means the Account, and the payee can still be picked.
- **The API never turns a payee's name into an Account.** Its clients make a transfer only by sending the other Account's ID.
- **Account names are unique in the Workspace too**, ignoring case and surrounding spaces, so that a typed name means only one Account.
- **A transaction without a payee stores none.** The web app calls it an unknown payee, in the User's language.
- **Recurring transactions keep their payee as text** for now. The payee is found or created with each transaction they create, and the text never makes a transfer.

## Considered options
- **Keep the text and only suggest names used before**: enough for what Users see at first and needs no migration, but renaming, merging and totals need the record anyway.
- **Payees that Users create and manage themselves**: could hold more than a name, but adds a step before a transaction can be entered, and leaves unused ones behind.
- **Only picking an Account makes a transfer**, as ADR 0017 decided: a typed name never changes another Account, but the same name then means different things depending on how it was entered.
- **A stored default payee, such as "Unknown"**: every transaction would have one, but its name would be in one language for all members of a Workspace and could clash with a real payee.

## Consequences
- A User can make a transfer by typing alone, so the form has to say clearly that it adds a transaction to the other Account.
- A new payee can't be typed if an Account has its name.
- Typing an existing payee's name in another case keeps the existing spelling, even if only that transaction uses it. It can't be corrected until payees can be renamed ([#120](https://github.com/Lymml-com/kontorfish/issues/120)).
- Existing Accounts can share a name. The migration keeps one as it is and numbers the others, such as "Savings (2)", because deleting them would lose transactions and change other balances.
- Two people can name the same new payee at the same time, or name one while its last transaction is deleted. Neither may fail or leave a transaction without its payee.
- Until recurring transactions point to payees, one can bring back a name after its payee was renamed or merged. They should do so before renaming is added.
