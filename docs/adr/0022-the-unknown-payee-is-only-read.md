# 22. The unknown payee exists only when reading

- Status: accepted
- Date: 2027-01-01
- Amends: [ADR 0018](0018-payees-exist-through-transactions.md) (the unknown payee is no longer only a label in the web app)

## Context
An expense or income without a payee stores none, and the web app calls that an unknown payee (ADR 0018). Users want to see these transactions together and compare their sum with those of real payees ([#153](https://github.com/Lymml-com/kontorfish/issues/153)). For that, the unknown payee has to behave like a payee.

## Decision
- **The API returns the unknown payee along with the payees**, marked as unknown and without a name. The web app names it in the User's language.
- **Nothing is stored for it.** Having no payee stays the only way to say that the payee is unknown.
- **It can't be changed**: not renamed, not merged and not picked in a form. Leaving the payee empty has the same effect as picking it.
- **Only expenses and income count as having an unknown payee.** Transfers and opening transactions have no payee either, and every query for the unknown payee has to leave them out.

## Considered options
- **A fixed payee record in every Workspace**, marked with a flag so that it needs no name: queries could treat it like any other payee. But it needs a migration and exceptions to the rules for creating, deleting, renaming, merging and suggesting payees, and there would be two ways to say that there is no payee.

## Consequences
- No data has to be migrated.
- Queries for payees need a case of their own for the unknown one.
