# Contributing to Kontorfish

Thanks for your interest. Kontorfish is in early development, so expect things to move.

## Reporting bugs and requesting features

Open an issue with one of the [issue forms](https://github.com/Lymml-com/kontorfish/issues/new/choose). New issues get the `needs-triage` label until a maintainer has looked at them.

Don't report security vulnerabilities in a public issue.

## How work is tracked

- Larger pieces of work are a parent issue (type Feature) with sub-issues (type Task) for each slice. Blocking relationships between issues are set with GitHub's issue dependencies.
- Triage labels show where an issue stands: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`. See [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md).
- Issues labelled `ready-for-agent` may be picked up by AI coding agents. Assign yourself before starting so work isn't duplicated.

## Making changes

1. Pick an open, unassigned issue that isn't blocked, or open one first for anything bigger than a small fix.
2. Branch from `main`.
3. Read the ADRs in [`docs/adr/`](docs/adr/) that touch the area you're changing. If your change goes against one, say so in the PR. Significant decisions get a new ADR.
4. Open a pull request. Write `Closes #<issue>` in the description so the issue closes on merge.

Pull requests are squash-merged and need one approving review. The PR title becomes the commit title on `main`, so make it a short description of the change.

### Texts and translations

Kontorfish is available in English and German, so a change that adds or changes a text does it in both languages; CI fails if one is missing. The German terms are in the [glossary](GLOSSARY.md), and German text addresses the User as "du". [`web/CLAUDE.md`](web/CLAUDE.md#translations) explains where the texts go.

You don't speak German? A machine translation is welcome if you say so in the PR. A maintainer reviews the German either way.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
