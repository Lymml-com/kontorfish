# Kontorfish

Self-hostable, open-source personal finance app. Monorepo: `backend/` (.NET 11), `web/` (Angular SSR, Nx), `deploy/` (self-hosting), `docs/`.

- Decisions that concern only this repo go in `docs/adr/NNNN-title.md`. Read the existing ADRs before changing the stack or architecture.
- Self-hosting must stay simple: anything new has to run from `deploy/` without extra manual setup.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`Lymml-com/kontorfish`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.
