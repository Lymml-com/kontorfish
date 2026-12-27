# 9. CI, versioning and releases

- Status: accepted
- Date: 2026-12-18
- Amends: [ADR 0004](0004-single-container-image.md) (how the image is built)

## Context
Kontorfish has no CI yet. Self-hosters pull `ghcr.io/lymml-com/kontorfish` (ADR 0004) and need to know which tags they can pin and stay on safely. A finance app migrates its database on start, so a breaking upgrade has to be visible in the version. The image build currently compiles the .NET and Angular output inside the Dockerfile, so the image doesn't contain the exact output that the tests ran against.

## Decision
- **GitHub Actions** runs CI. The repo is public on GitHub, the image goes to ghcr, and contributors can see the checks on their PRs.
- **Trunk-based.** `main` is always releasable. A release is a tag on `main`. A maintenance branch `release/<major>.x` is created only when an older major needs a fix. There are no long-lived branches per version.
- **SemVer, and the version comes only from the git tag** (`v1.2.3`). It is never written into files by hand. During `0.x`, every minor may break.
- **Images are built from CI artifacts.** A bash script, `build/artifacts.sh`, builds the Angular SSR output once and the API publish plus the migration bundle for each architecture (cross-compiled on x64). The Dockerfile only copies that output into the runtime stage. CI and local builds use the same script, so there is one build path.
- **Workflows by trigger:** `pr.yml` (PRs), `main.yml` (pushes to `main`), `nightly.yml` (schedule) and `release.yml` (version tags). They call shared reusable workflows. `cleanup.yml` (weekly) is separate, so a failed cleanup never blocks publishing. In `pr.yml`, a `changes` job applies path filters; `main.yml`, `nightly.yml` and `release.yml` always run everything. A single aggregate job in `pr.yml`, `ci-ok`, is the only required check.
- **Every PR runs the full check set** for the areas it touches: backend build, format, unit, architecture and integration tests; web lint, format, build, Vitest, Storybook tests and `contract:check`; an amd64 image build with the e2e tests against it.
- **Test results and coverage use only free actions.** A shared composite action, `.github/actions/test-report`, writes test results (dorny/test-reporter) and line coverage (irongut/CodeCoverageSummary) to the job summary, uploads an HTML coverage report (danielpalme/ReportGenerator-GitHub-Action) as an artifact and fails the job below a minimum line coverage. PRs get one updated comment (marocchino/sticky-pull-request-comment), except fork PRs, whose token can't write. Only unit tests count for coverage (backend `Kontorfish.Api.Tests`, web Vitest).
- **`nightly` images.** Only the nightly run and releases publish images; pushes to `main` run the checks and publish nothing. The nightly run builds the multi-arch image from `main` and publishes it as `nightly`, only if the commit or a base-image digest (`aspnet`, `node`) differs from the current `nightly`. The image's OCI labels record those inputs. Comparing image digests wouldn't work, because builds are not byte-identical. A maintainer can start the run by hand when a change can't wait for the night.
- **A weekly cleanup removes old builds.** Candidates are untagged images last updated more than 30 days ago; most are earlier nightly builds, which lose the `nightly` tag to the next one. An image tagged `nightly`, `latest` or with a version is never deleted, however old it is. Platform images, attestations and SBOMs stay or go with their image; an attestation whose image no longer exists is deleted whatever its age. `dataaxiom/ghcr-cleanup-action` does this, because `actions/delete-package-versions` would treat platform images as ordinary untagged versions. Scheduled runs are dry runs until a maintainer has reviewed one and switched deletion on.
- **Releases.** Pushing `vX.Y.Z` checks that the commit is on `main` or a `release/*` branch, then rebuilds with that version, runs the full suite and e2e, and pushes `X.Y.Z`, `X.Y`, `X` and `latest`. During `0.x` it pushes `0.Y.Z` and `0.Y`, but no `0`. A pre-release (`vX.Y.Z-rc.N`) pushes only its exact tag. A GitHub Release is created; how the changelog is written is decided later.
- **Release tags are immutable.** No published version tag is ever rebuilt or moved to a new base image. A base-image fix that matters ships as a patch release. Only maintainers may create `v*` tags, and no one may update or delete them.
- **Supply chain.** Third-party actions are pinned to a commit SHA. Every published image carries a build-provenance attestation and an SBOM. Workflows default to read-only permissions; only publishing, the cleanup of old builds and the PR comment get write access.

## Considered options
- **Azure Pipelines**, like the other Lymml repos: needs a service connection and a token for ghcr, and outside contributors can't see the logs.
- **A branch per major from the start** (`v24`): every fix would be cherry-picked across branches even while only one major is in use.
- **CalVer** (`2026.12.0`): there is no tag a self-hoster can pin to avoid breaking changes and destructive migrations.
- **Publishing on every push to `main`** (as `edge` and `sha-<short commit>`, done until 2026-12-27): an image per merge fills the registry with builds nobody uses, and gives self-hosters who follow `main` several updates a day. One a night is enough, and a run started by hand covers urgent fixes.
- **A `sha-<short commit>` tag on nightly builds**: a named way back to an earlier build, but one more kind of temporary tag to explain and clean up. An earlier nightly stays reachable by digest until the cleanup removes it.
- **Releases by promoting a `nightly` image**: the version is compiled into the build, so a release has to be rebuilt.
- **Refreshing release tags with new base images** (linuxserver.io style): `1.2` and `1.2.3` would then point to different images.
- **Keeping the source build in the Dockerfile, or two Dockerfiles**: two build paths drift apart, and the image would not contain the tested output.
- **One workflow file per area with `paths` filters**: a skipped workflow leaves its required check pending, so the PR can't be merged.
- **GitHub code coverage** (`actions/upload-code-coverage`): needs GitHub Code Quality enabled for the repository, which we don't want to pay for.

## Consequences
- Building the image locally takes two steps (`build/artifacts.sh`, then `docker buildx build`) and needs the .NET SDK and Node in addition to Docker. On Windows, the script runs in WSL.
- A published version never changes. Self-hosters can pin `X` and get no breaking change.
- arm64 is built only by the nightly run and releases, so a break shows up the next night instead of at the commit that caused it. Nothing is pushed if the build fails.
- SHA-pinned actions need regular updates; automating that is a separate decision.
