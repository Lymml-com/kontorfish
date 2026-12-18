# Kontorfish

A self-hostable, open-source app for getting your personal finances in order.

> Status: early planning. There is no runnable code yet.

## Repository layout

| Folder | Contents |
|---|---|
| `backend/` | .NET 11 API |
| `web/` | Angular web app (SSR) in an Nx workspace |
| `deploy/` | Self-hosting: container images, Docker Compose, example config |
| `docs/` | Documentation; architecture decisions live in `docs/adr/` |

## Decisions

Architecture decisions are recorded as ADRs in [`docs/adr/`](docs/adr/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
