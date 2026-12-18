# Kontorfish

Self-hostable, open-source personal finance app. Monorepo: `backend/` (.NET 11, Aspire), `web/` (Angular SSR, Nx), `e2e/` (end-to-end tests against the image), `build/` (`artifacts.sh`, `image-inputs.sh`, `release.sh`, `registry.sh`, and a `*.test.sh` for each), `docker/` and `Dockerfile` (the single image), `docs/`.

- Decisions that concern only this repo go in `docs/adr/NNNN-title.md`. Read the existing ADRs before changing the stack or architecture.
- Self-hosting must stay simple: Kontorfish ships as one container image plus PostgreSQL (ADR 0004), and everything new has to run from that single image without extra manual setup.
- Backend build, format and test commands: `backend/README.md`. Image build and e2e commands: root `README.md`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`Lymml-com/kontorfish`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.
