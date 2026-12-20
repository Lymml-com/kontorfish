# 14. API errors carry codes

- Status: accepted
- Date: 2026-12-20

## Context
The API explains invalid input in English sentences, and the web app shows them as they are. With several languages (ADR 0013), either the API translates them or the web app has to recognise each error. The API already answers with Problem Details (RFC 9457), which leaves open how to identify the error of a single field.

## Decision
- **The API answers errors with Problem Details (RFC 9457).** Invalid input adds an `errors` list, an extension the RFC allows:

  ```json
  { "pointer": "#/name", "code": "name.tooLong", "params": { "max": 100 }, "detail": "The name can have at most 100 characters." }
  ```

- **`pointer`** is a JSON Pointer to the field, **`code`** identifies the error, and **`params`** holds the values its message needs. **`detail`** is English, for other API clients and for debugging.
- **Codes are part of the contract.** They keep their meaning, and the wording of `detail` may change at any time.
- **The web app writes every message a User reads**, from the code and its values. For a code it doesn't know, it shows a general message.
- **Errors from ASP.NET Core Identity get the same shape.** Identity already has codes of its own, such as `PasswordTooShort`.

## Considered options
- **The API translates its messages**: the web app stays simple, but translations live in two places, and the API has to know the User's language.
- **ASP.NET Core's default `errors`, a dictionary of fields and sentences**: needs no work, but has no codes and no values.
- **A problem `type` for each error**: is what the RFC intends for whole responses, but one response can report several invalid fields.

## Consequences
- The contract changes for creating and editing Accounts and for sign-up.
- A new code needs a message in every language.
- Responses to malformed request bodies come from ASP.NET Core and have no codes; the web app shows its general message.
