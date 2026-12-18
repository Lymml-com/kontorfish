# Kontorfish

Self-hostable, open-source personal finance app. Monorepo: `backend/` (.NET 11), `web/` (Angular SSR, Nx), `deploy/` (self-hosting), `docs/`.

- Decisions that concern only this repo go in `docs/adr/NNNN-title.md`. Read the existing ADRs before changing the stack or architecture.
- Self-hosting must stay simple: anything new has to run from `deploy/` without extra manual setup.
