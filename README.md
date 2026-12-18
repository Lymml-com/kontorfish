# Kontorfish

A self-hostable, open-source app for getting your personal finances in order.

> Status: early development. The backend and the web app run; there are no features yet.

## Repository layout

| Folder | Contents |
|---|---|
| `backend/` | .NET 11 API, Aspire AppHost and backend tests |
| `web/` | Angular web app (SSR) in an Nx workspace |
| `e2e/` | Playwright end-to-end tests against the built container image (or any base URL) |
| `docker/` | Files baked into the image: s6-overlay services and the health check |
| `docs/` | Documentation; architecture decisions live in `docs/adr/` |

The `Dockerfile` at the root builds the single image.

## Self-hosting

Kontorfish ships as a single container image that runs next to PostgreSQL ([ADR 0004](docs/adr/0004-single-container-image.md)). Everything runs from that image without extra manual setup.

The image exposes one port, 8080, and reads the database connection from `ConnectionStrings__kontorfish` (for example `Host=db;Database=kontorfish;Username=kontorfish;Password=...`). Inside, s6-overlay first runs the migration bundle; if it fails, the container stops. Then it starts the .NET API and the Node SSR server and restarts either if it crashes. The API serves `/api` and forwards every other path to SSR, which listens on loopback only. The health check requests `/api/health` and `/` through port 8080.

Set `AllowedHosts` to the domain(s) you serve Kontorfish under, separated by `;` (for example `AllowedHosts=finance.example.com`). The API and the SSR server then reject requests for any other `Host` with 400. Unset, every host is accepted, which is fine for trying it out but not behind a public domain. `127.0.0.1` is always accepted, because the health check and the SSR server's own API calls use it.

## Container image and end-to-end tests

Needs Docker with buildx. Run from the repository root.

| What | Command |
|---|---|
| Build the image for this machine | `docker buildx build -t kontorfish:dev --load .` |
| Build for amd64 and arm64 (`--load` needs Docker's containerd image store; nothing is pushed) | `docker buildx build --platform linux/amd64,linux/arm64 -t kontorfish:dev --load .` |

The e2e tests live in `e2e/` (Node 24, its own `package.json`). Once per clone, from `e2e/`: `npm ci` and `npx playwright install chromium`.

| What (from `e2e/`) | Command |
|---|---|
| Start `kontorfish:dev` plus Postgres, run the tests, remove everything | `npm run test:image` |
| Start or stop that stack yourself (on http://localhost:8080) | `npm run image:up` / `npm run image:down` |
| Run the tests against a running app (default `http://localhost:8080`) | `BASE_URL=<url> npm test` |
| Against the Aspire stack | Start the AppHost (see `backend/README.md`), then `BASE_URL=<url of the web resource from the dashboard> npm test` |

`KONTORFISH_IMAGE` and `KONTORFISH_PORT` change the image and host port that `npm run test:image` uses.

## Development

See [`backend/README.md`](backend/README.md) for how to run the stack with Aspire and the backend commands, and [`web/README.md`](web/README.md) for the web commands (serve, lint, format check, build, test).

## Decisions

Architecture decisions are recorded as ADRs in [`docs/adr/`](docs/adr/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
