# Kontorfish

A self-hostable, open-source app for getting your personal finances in order.

> Status: early development. You can sign up as the first User, sign in and out, and create and edit Accounts, with a starting balance if you like. Each Account has a page where you can record, edit and delete expenses and income and see its transactions, with upcoming ones in a section of their own. You can also record a transaction from the start page and choose its Account, move a transaction to another Account, pick a payee you have used before, transfer money between two Accounts with a single entry, and correct, delete or add an Account's starting balance. The start page shows the balances and the total, and what they will be after the upcoming transactions. A transfer appears in both Accounts and can be edited and deleted from either. You can also change which Accounts it connects, turn it back into an expense or income, and turn a transaction you have already recorded into a transfer. Expenses and income that repeat, such as rent or a salary, can be set up as recurring transactions, and Kontorfish then adds each of them on its day by itself. So can transfers, such as a monthly amount to savings. Kontorfish is available in English and German, and you can choose the language, the formats and the time zone in your Preferences.

## Repository layout

| Folder     | Contents                                                                                                                                                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/` | .NET 11 API, Aspire AppHost and backend tests                                                                                                                                                                                                                                                                                            |
| `web/`     | Angular web app (SSR) in an Nx workspace                                                                                                                                                                                                                                                                                                 |
| `e2e/`     | Playwright end-to-end tests against the built container image (or any base URL)                                                                                                                                                                                                                                                          |
| `build/`   | `artifacts.sh`, which builds the output the image is made from and records its version; `image-inputs.sh`, which writes the image's labels and annotations and decides whether CI publishes it; `release.sh`, the release rules; `registry.sh`, the image name and its published tags; a `*.test.sh` for each, sharing `test-helpers.sh` |
| `docker/`  | Files baked into the image: s6-overlay services and the health check                                                                                                                                                                                                                                                                     |
| `docs/`    | Documentation; architecture decisions live in `docs/adr/`                                                                                                                                                                                                                                                                                |

The `Dockerfile` at the root builds the single image from the output of `build/artifacts.sh`.

## Self-hosting

Kontorfish ships as a single container image that runs next to PostgreSQL ([ADR 0004](docs/adr/0004-single-container-image.md)). Everything runs from that image without extra manual setup.

The image exposes one port, 8080, and reads the database connection from `ConnectionStrings__kontorfish` (for example `Host=db;Database=kontorfish;Username=kontorfish;Password=...`). Inside, s6-overlay first runs the migration bundle; if it fails, the container stops. Then it starts the .NET API, the Node SSR server and the background worker and restarts any of them that crashes. The API serves `/api` and forwards every other path to SSR, which listens on loopback only. The worker checks every minute which recurring transactions are due and creates their transactions, also those missed while the container was down; it has no port and no settings. The health check requests `/api/health` and `/` through port 8080; `/` redirects it to the sign-up or sign-in page. It also fails if the worker isn't running, or if for five minutes no check has worked, for example because the database is read-only; `docker inspect` shows the reason. A recurring transaction that is broken itself doesn't make it fail, but the worker logs it as an error every minute. Once signed in, you can see the instance's health and version on the page `/health`.

Set `AllowedHosts` to the domain(s) you serve Kontorfish under, separated by `;` (for example `AllowedHosts=finance.example.com`). The API and the SSR server then reject requests for any other `Host` with 400. Unset, every host is accepted, which is fine for trying it out but not behind a public domain. `127.0.0.1` is always accepted, because the health check and the SSR server's own API calls use it.

### Which image to use

The image is `ghcr.io/lymml-com/kontorfish`, for amd64 and arm64. Until the first release, only `nightly` exists. Tags that start with `sha256-` aren't images to run; they hold the attestations.

| Tag                                            | What it promises                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `X.Y.Z`, or a pre-release such as `X.Y.Z-rc.1` | Never changes: a published version is never rebuilt or moved.                                                                                   |
| `X.Y`                                          | The newest `X.Y.Z`, so you get its fixes. Moves with each patch release.                                                                        |
| `X`                                            | The newest version of that major, without breaking changes. There is no `0`, because during `0.x` every minor may break; use `0.Y` until `1.0`. |
| `latest`                                       | The highest released version, never a pre-release. It can bring breaking changes.                                                               |
| `nightly`                                      | The build of `main` from the last nightly run that passed all checks. Not a release, and it can break at any time.                              |

Use `X.Y`, or `X` from `1.0` on, to get fixes without breaking changes, or `X.Y.Z` to decide on every update yourself. You can also pin a version's digest (`ghcr.io/lymml-com/kontorfish@sha256:...`). Don't pin the digest of a `nightly` build: it can be deleted once a newer build has replaced it.

To verify that an image was built by this repository's CI, use the [GitHub CLI](https://cli.github.com/), signed in to GitHub (`gh auth login`), with the tag or digest you run:

```sh
gh attestation verify oci://ghcr.io/lymml-com/kontorfish:nightly \
  --repo Lymml-com/kontorfish \
  --signer-workflow Lymml-com/kontorfish/.github/workflows/_publish.yml
```

### First sign-up

A new instance has no User and no default password. Open any page, which leads to the sign-up form, and create the first User with an email address and a password of 15 to 128 characters; spaces and any other characters are allowed. That User becomes Admin and is signed in right away, and sign-up closes for good, even if every User is deleted later. It needs no mail server: Kontorfish sends no email and doesn't verify the address.

**Sign up before others can reach the instance.** Whoever signs up first becomes Admin, so do it before you open a port to the internet or add the instance to your reverse proxy. If you find a sign-in form instead and it wasn't you, someone else was first: start over with an empty database.

Sessions last 30 days and are renewed while you use Kontorfish. The sign-out button ends the session in that browser only. A forgotten password can't be reset yet.

Five failed attempts lock sign-in for five minutes, even with the right password. The sign-in form doesn't say whether the address, the password or the lock was the reason, so that it doesn't reveal which addresses exist.

### HTTPS and reverse proxies

Plain HTTP works, for example in your home network, but then your password, session cookie and finances travel unencrypted. **Use HTTPS if you can, and always if the instance can be reached from the internet.** Kontorfish doesn't handle certificates itself; put a reverse proxy such as Caddy, Traefik or nginx in front of port 8080.

The proxy must:

- **Send `X-Forwarded-Proto: https`** when the browser uses HTTPS, replacing any value the browser sent. Kontorfish then marks the session cookie `Secure`, so browsers never send it over plain HTTP. Without it, everything seems to work but the cookie isn't `Secure`.
- **Keep the original `Host` header.** Kontorfish checks it against `AllowedHosts` and ignores `X-Forwarded-Host`.
- **Redirect HTTP to HTTPS**, and be the only way in: don't publish port 8080 to the internet as well.

Caddy and Traefik send both headers by default; redirects are on by default in Caddy and need configuring in Traefik. In nginx, set `proxy_set_header Host $host;` and `proxy_set_header X-Forwarded-Proto $scheme;`. If several proxies are chained, the last one has to pass on the protocol the browser used.

By default, Kontorfish accepts `X-Forwarded-Proto` from loopback and private addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), so a proxy in the same Docker Compose project or home network needs no setup. If your proxy reaches Kontorfish from another address, or you want to accept only one proxy, set `Kontorfish__TrustedProxies` to IP addresses or CIDR ranges separated by `;` (for example `Kontorfish__TrustedProxies=203.0.113.7;198.51.100.0/24`). It replaces the private addresses; loopback is always accepted, because the SSR server calls the API from there. [ADR 0011](docs/adr/0011-trusted-proxies.md) explains the choice.

To check the setup, sign in over HTTPS and look at the cookie `.AspNetCore.Identity.Application` in the browser's developer tools: `Secure` must be set. If you used the instance over plain HTTP before, sign in again after switching to HTTPS, because the old cookie isn't `Secure`.

### Restarts, upgrades and backups

PostgreSQL is the only thing that holds data. You can restart the container or replace it with a newer image, and Users stay signed in: the keys that encrypt the session cookies are in the database too, so the container needs no volume.

**Keep database backups as safe as a password.** They contain those keys, and whoever has them can forge a session and get in without a password.

## Container image and end-to-end tests

Needs Docker with buildx, the .NET SDK from `backend/global.json` and Node 24. On Windows, run the commands in WSL. Run from the repository root.

Building takes two steps ([ADR 0009](docs/adr/0009-ci-versioning-and-releases.md)). `build/artifacts.sh` builds the Angular SSR output once and the API, the worker and the migration bundle for each architecture into `artifacts/`. It runs `npm ci` and `dotnet tool restore` itself and cross-compiles on any machine. It computes the version once (`MinVerVersionOverride` if set, otherwise MinVer's for the commit), builds everything with it and writes it to `artifacts/version`. The Dockerfile only copies that output, so the image contains exactly what was built. Every run deletes `artifacts/` first.

| What                                                                                          | Command                                                                             |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Build the artifacts for amd64 and arm64                                                       | `build/artifacts.sh`                                                                |
| Build the artifacts for some architectures only                                               | `build/artifacts.sh amd64` (or `arm64`, or both)                                    |
| Build the image for this machine                                                              | `docker buildx build -t kontorfish:dev --load .`                                    |
| Build for amd64 and arm64 (`--load` needs Docker's containerd image store; nothing is pushed) | `docker buildx build --platform linux/amd64,linux/arm64 -t kontorfish:dev --load .` |

The image build fails with a "not found" error on `artifacts/linux-<arch>` if the artifacts for a target architecture are missing.

CI publishes the image to `ghcr.io/lymml-com/kontorfish` only from the nightly run, as `nightly` (`.github/workflows/nightly.yml`), and from releases (see below). A push to `main` runs the checks but publishes nothing; to get a change into an image right away, a maintainer can start the nightly workflow by hand on `main`. The nightly run publishes only if the commit or the digest of a base image (`aspnet`, `node`) differs from the labels of the current `nightly`. `build/image-inputs.sh` reads the base-image digests, writes the labels and annotations and makes that decision; `build/image-inputs.test.sh` tests it without Docker or network.

A weekly cleanup (`.github/workflows/cleanup.yml`) covers untagged images older than 30 days, which are mostly earlier nightly builds. It never touches `nightly`, `latest` or a version. For now, scheduled runs only list what they would delete. A maintainer can also start it by hand, as a dry run by default; [ADR 0009](docs/adr/0009-ci-versioning-and-releases.md) has the full rule.

To release, a maintainer tags a commit on `main` (or on a `release/<major>.x` branch for a fix to an older major) and pushes the tag: `git tag v0.2.0 && git push origin v0.2.0`. The release workflow checks that the tag is SemVer and the commit is on one of those branches, runs all checks with that version (the e2e tests check that the image reports it) and pushes the image as `X.Y.Z`, `X.Y`, `X` and `latest` (during `0.x`: `0.Y.Z`, `0.Y` and `latest`). A pre-release such as `v0.2.0-rc.1` pushes only its exact tag. A floating tag (`X.Y`, `X`, `latest`) moves only if no higher version in its range is published, and the workflow fails rather than overwrite a published version. It then creates a GitHub Release with generated notes. `build/release.sh` holds these rules and `build/registry.sh` lists the published tags; `build/release.test.sh` and `build/registry.test.sh` test them without Docker or network.

The e2e tests live in `e2e/` (Node 24, its own `package.json`). Once per clone, from `e2e/`: `npm ci` and `npx playwright install chromium`.

| What (from `e2e/`)                                                     | Command                                                                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Start `kontorfish:dev` plus Postgres, run the tests, remove everything | `npm run test:image`                                                                                               |
| Start or stop that stack yourself (on http://localhost:8080)           | `npm run image:up` / `npm run image:down`                                                                          |
| Run the tests against a running app (default `http://localhost:8080`)  | `BASE_URL=<url> npm test`                                                                                          |
| Against the Aspire stack                                               | Start the AppHost (see `backend/README.md`), then `BASE_URL=<url of the web resource from the dashboard> npm test` |

Every run needs an empty database, because its first step is the first sign-up. The other tests run afterwards as the User it creates: most reuse that session, and those about signed-out visitors start without one. To run them again, restart the stack first (`npm run image:down && npm run image:up`, or the AppHost). Because all share one User, the tests of transactions run after those, and then the tests that save Preferences on their own. The last two tests stop the worker, and restart and recreate the app's container; they are skipped when `BASE_URL` is set.

`KONTORFISH_IMAGE` and `KONTORFISH_PORT` change the image and host port that `npm run test:image` uses.

## Development

See [`backend/README.md`](backend/README.md) for how to run the stack with Aspire and the backend commands, and [`web/README.md`](web/README.md) for the web commands (serve, lint, format check, build, test).

## Decisions

Architecture decisions are recorded as ADRs in [`docs/adr/`](docs/adr/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
