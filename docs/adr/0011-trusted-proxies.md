# 11. Which reverse proxies to trust

- Status: accepted
- Date: 2026-12-19

## Context
The session cookie must be `Secure` when the site is served over HTTPS ([ADR 0010](0010-authentication.md)). Behind a reverse proxy that terminates TLS, the API only sees HTTP, so it depends on the proxy's `X-Forwarded-*` headers. Any client can send those headers too. ASP.NET Core accepts them from loopback only by default, which never matches a proxy in another container.

What forging each header would achieve:

- **`X-Forwarded-Proto`**: the client changes the `Secure` flag and the scheme of its own responses. A website can't make a visitor's browser send the header across origins, because the API allows no CORS requests.
- **`X-Forwarded-Host`**: a host that the `AllowedHosts` check hasn't seen, because that check runs on the real `Host` first.
- **`X-Forwarded-For`**: a false client address in anything that logs or limits by address. Nothing does so today.

## Decision
- The API accepts **only `X-Forwarded-Proto`**. Proxies must keep the `Host` header.
- It accepts the header from **loopback and private addresses** by default: `127.0.0.0/8`, `::1`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` and `fc00::/7`. That covers a proxy in the same Docker Compose project, on the host or in the home network.
- `Kontorfish__TrustedProxies` replaces the private addresses with a list of addresses and CIDR ranges. An invalid entry stops the API from starting.
- **Loopback is always accepted.** The SSR server calls the API from there on a visitor's behalf and passes on the page's protocol, so that a session cookie the API renews in its answer stays `Secure`.
- Only the last value of the header counts, the one set by the proxy that connects to Kontorfish.
- The SSR server trusts `X-Forwarded-Proto` too. It listens on loopback and gets the header only from the API, which always sets it itself.

## Considered options
- **Trust every sender** (`ASPNETCORE_FORWARDEDHEADERS_ENABLED`): nothing to configure and little risk today, but it also accepts `X-Forwarded-For`, and later features that rely on the scheme would inherit trust in strangers.
- **Trust nobody until configured**: the strictest, but a forgotten setting silently leaves the cookie without `Secure`, which is worse than a forged header.
- **A setting that always marks the cookie `Secure`**: no headers needed, but another mandatory step, and signing in over plain HTTP breaks.

## Consequences
- A proxy with a public address must be added to `Kontorfish__TrustedProxies`; until then the cookie isn't `Secure`.
- Clients in the same private network can forge the header, and with Docker's port publishing outside clients can appear to come from a private address. Both only affect their own responses.
- Anything that needs the client's address later, such as rate limiting, has to accept `X-Forwarded-For` and look at the trusted addresses again.
