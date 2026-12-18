# Kontorfish

A self-hostable, open-source app for getting your personal finances in order.

> Status: early development. The backend and the web app run; there are no features yet.

## Repository layout

| Folder | Contents |
|---|---|
| `backend/` | .NET 11 API, Aspire AppHost and backend tests |
| `web/` | Angular web app (SSR) in an Nx workspace |
| `e2e/` | End-to-end tests against the built container image (not created yet) |
| `docs/` | Documentation; architecture decisions live in `docs/adr/` |

## Self-hosting

Kontorfish ships as a single container image that runs next to PostgreSQL ([ADR 0004](docs/adr/0004-single-container-image.md)). Everything runs from that image without extra manual setup.

## Development

See [`backend/README.md`](backend/README.md) for how to run the stack with Aspire and the backend commands, and [`web/README.md`](web/README.md) for the web commands (serve, lint, format check, build, test).

## Decisions

Architecture decisions are recorded as ADRs in [`docs/adr/`](docs/adr/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
