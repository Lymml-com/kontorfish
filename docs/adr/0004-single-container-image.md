# 4. Single container image with multiple processes

- Status: accepted
- Date: 2026-12-18
- Supersedes: the self-hosting part of [ADR 0002](0002-tech-stack.md)

## Context
ADR 0002 planned one container for the .NET API and one for the Node SSR server, plus the database. We keep Angular SSR for now, so the app needs both runtimes. Background processing will follow, and each new process as its own container would grow the self-hoster's stack further. Projects like Immich, Paperless-ngx and OpenTodo show that one app container plus a database is what self-hosters expect.

The browser, the SSR server and future clients (e.g. an Android app) should all reach the API on the same origin: that allows same-site cookie auth for the web app, needs no CORS configuration on domains we don't know, and gives self-hosters one port to put behind their reverse proxy.

## Decision
- Kontorfish ships as **one image** (`ghcr.io/lymml-com/kontorfish`, amd64 and arm64) containing the .NET runtime and Node. Self-hosters run this image plus PostgreSQL.
- **s6-overlay** supervises the processes inside the container: it starts them in order, restarts crashed ones and forwards shutdown signals.
- **Migrations run once before anything else**, as an s6 one-shot step (an EF Core migration bundle) that the long-running processes depend on. It takes a Postgres advisory lock, so two replicas can't migrate at the same time.
- **.NET owns the only exposed port.** It serves `/api` itself and forwards every other request to the Node SSR process on localhost using YARP. Node is not reachable from outside the container.
- The container's health check covers every process, not only the API.
- Background workers, when they arrive, are further .NET processes started as s6 services in the same image. Their job queue lives in PostgreSQL. There is no Redis.

## Considered options
- **Separate API and web images**, routed by the self-hoster's reverse proxy or by Node: more containers, and every self-hoster must configure path routing correctly.
- **Drop SSR** and serve the static Angular build from .NET: simplest, but we keep SSR for now.
- **Node in front**, proxying `/api` to .NET: every API call, including those from future mobile clients, would pass through Node.
- **supervisord** instead of s6: needs Python in the image and has no real dependency ordering.

## Consequences
- One origin for browser, SSR and API, without CORS.
- The image is larger, because it carries two runtimes.
- A crashing process doesn't stop the container, so the health check must report it.
- A failed migration keeps the app from starting.
- Local development (Aspire, ADR 0006) runs the processes separately, so only end-to-end tests against the built image prove the container works.
- The Dockerfile currently builds the .NET and Angular output inside the image. Building outside and copying only the output in is planned in [issue #11](https://github.com/Lymml-com/kontorfish/issues/11).
