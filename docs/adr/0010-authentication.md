# 10. Authentication with ASP.NET Core Identity

- Status: accepted
- Date: 2026-12-19
- Amends: [ADR 0005](0005-code-structure.md) (Identity's ready-made endpoints are not slices)

## Context
ADR 0002 decided on built-in logins plus optional OIDC, and ADR 0004 on same-site cookies for the web app, but neither says what to build on. Instances can be reachable from the internet, while self-hosting must need no extra setup, so no mail server and no mandatory HTTPS. The first version only needs sign-in and sign-out; OIDC, 2FA and passkeys should be possible later without replacing the foundation.

## Decision
- **ASP.NET Core Identity** stores the Users in PostgreSQL through EF Core, without its role tables. Its ready-made endpoints (`MapIdentityApi`) are mapped under `/api`. 2FA and token sign-in therefore exist in the API, but the web app doesn't use them yet. Resetting a password, confirming an address and refreshing a token are mapped too, but closed: they answer 401 without a session, because they need email or tokens, which Kontorfish doesn't use yet. Passkeys aren't among these endpoints.
- **Our own slices** cover what Identity lacks: sign-out, and whether a User exists yet.
- **Sign-up is open only until the first User has signed up.** The web app then shows a sign-up form instead of the sign-in form. That first User becomes Admin and is signed in right away. Afterwards the API rejects `/register`, also when two sign-ups arrive at the same time. The first sign-up is recorded in its own table, so sign-up stays closed even if every User is deleted; otherwise a stranger could become Admin of an instance that still holds data.
- **Users sign in with email and password.** The email address is unique but not verified, and Kontorfish sends no email.
- **Passwords follow OWASP:** 15 to 128 characters, every character allowed, no composition rules. PBKDF2-HMAC-SHA512 runs at least 220,000 iterations, because Identity's default of 100,000 is below OWASP's figure. Five failed attempts lock sign-in for five minutes, also when they arrive at the same time or at several containers.
- **The session is a cookie** that lasts 30 days and is renewed while in use. The Data Protection keys that encrypt it are stored in PostgreSQL, so sessions survive restarts and upgrades without a volume. Sign-out ends the session in that browser only.
- **Plain HTTP works.** The cookie is marked `Secure` whenever the site is served over HTTPS, which the docs recommend.
- **Every API endpoint requires sign-in by default.** Exceptions are explicit: `/api/health` and the endpoints needed before signing in. The API answers 401; the web app redirects pages to sign-in.

## Considered options
- **Cookie authentication with our own user table**: smaller today, but lockout, linking OIDC logins, 2FA and passkeys would be our own security-critical code.
- **OpenIddict**: makes Kontorfish an identity provider for other apps, which it isn't, and still needs a user store.
- **Identity with only our own endpoints**: fits ADR 0005 better, but rewrites what Identity already provides.
- **Open sign-up**: a poor default for a finance app that may be on the internet.
- **A setup code from the container log, or the first User from environment variables**: protects against a stranger signing up first, but adds a setup step or leaves a password in the Compose file.

## Consequences
- An instance has exactly one User until Admins can add more.
- On a public instance, a stranger can sign up before the person who runs it does. That person notices at once, because the sign-up form is gone, and there is no data yet.
- Without email, a forgotten password can't be reset.
- Opening sign-up again takes access to the database: every User and the recorded first sign-up have to be deleted there.
- Someone who knows a User's email address can lock them out for five minutes at a time.
- A database backup contains the keys that protect the session cookies, so it must be kept as safe as a password.
- Adding passkeys later needs our own endpoints and a migration for Identity's passkey table.
- Identity's endpoints are part of the API's attack surface even though no UI uses them.
- Server-side rendering must pass the browser's cookie on to the API to render signed-in pages.
- Rejecting common or breached passwords, which OWASP also recommends, is a later improvement.
