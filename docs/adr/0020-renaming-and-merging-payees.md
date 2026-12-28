# 20. Payees can be renamed and merged

- Status: accepted, amended by [ADR 0021](0021-the-api-refers-to-payees-by-id.md)
- Date: 2026-12-28
- Amends: [ADR 0018](0018-payees-exist-through-transactions.md) (the API uses payees' IDs for managing them)

## Context
A misspelled or outdated payee can only be corrected one transaction at a time, and two names for the same one, such as "Rewe" and "Rewe Markt", stay separate ([#120](https://github.com/Lymml-com/kontorfish/issues/120)). Transactions and recurring transactions point to payees, but the forms for them send the payee's name.

## Decision
- **Renaming a payee changes its name everywhere**, also on past transactions.
- **A payee can't take the name of another payee.** Kontorfish offers to merge the two instead. Changing only the case of its own name is an ordinary rename.
- **A payee can take the name of an Account.** What names the payee still points to it and doesn't become a transfer. Typing that name still means the Account (ADR 0018).
- **Merging moves everything that names one payee to another, which the User keeps**, and deletes the first. It can't be undone, so the User has to confirm it.
- **Old names aren't remembered.** Typing one after a rename or merge creates a new payee.
- **The first change wins for payees too** ([ADR 0016](0016-first-change-wins.md)). Renaming needs the payee's version, and merging needs those of both. A new transaction doesn't change its payee.
- **Renaming also counts as a change to every transaction and recurring transaction that names the payee**, as merging does. Otherwise, a form that was open before would bring the old name back.
- **Listing, renaming and merging payees use IDs**, because the name is what changes. Transactions and recurring transactions still take and return names.

## Considered options
- **Reject the name of an Account**: such a payee can only be picked, not typed, but the links make clear which of them is meant.
- **Make merging undoable**: would have to remember which payee everything came from, including what was edited since.
- **Remember old names**: would catch old spellings, but Users would need a way to see and remove them.
- **Accept outdated forms after a rename**: changes only one row, but saving such a form creates the old payee again without anyone noticing.
- **Use IDs for transactions too**: is less ambiguous, but a User can type a payee that doesn't exist yet, so requests would need both forms. Left for later.

## Consequences
- Renaming a payee updates all rows that name it, and whoever has one of them open has to open it again.
- A form for a new transaction that was open during a rename or merge can still create the old payee again.
- A transaction that is added while a User confirms a merge is moved too, so more can move than the confirmation said.
