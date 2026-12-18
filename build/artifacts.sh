#!/usr/bin/env bash
# Builds everything the container image copies (ADR 0009) into artifacts/:
#   artifacts/web/                    Angular SSR production build (platform-independent)
#   artifacts/linux-<arch>/api/       framework-dependent API publish
#   artifacts/linux-<arch>/migrate/   EF Core migration bundle (efbundle)
# Usage: build/artifacts.sh [amd64] [arm64]   (default: both; names match Docker's TARGETARCH)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/artifacts"
archs=("$@")
[ ${#archs[@]} -eq 0 ] && archs=(amd64 arm64)

for arch in "${archs[@]}"; do
  case "$arch" in
    amd64 | arm64) ;;
    *) echo "unknown architecture '$arch' (expected amd64 or arm64)" >&2; exit 2 ;;
  esac
done

# Start clean, so a multi-arch image build never picks up another run's leftovers.
rm -rf "$out"
mkdir -p "$out"

echo "==> web"
export NX_DAEMON=false NX_NO_CLOUD=true NX_SKIP_NX_CACHE=true
(
  cd "$root/web"
  npm ci --no-audit --no-fund
  npx nx build web --configuration=production
)
cp -R "$root/web/dist/apps/web" "$out/web"

# The OpenAPI document is a development artifact (ADR 0007); don't regenerate it here.
export OpenApiGenerateDocumentsOnBuild=false DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
cd "$root/backend"
dotnet tool restore
for arch in "${archs[@]}"; do
  # .NET calls amd64 x64. A full RID is needed so a build on macOS or Windows still targets Linux.
  rid="linux-$([ "$arch" = amd64 ] && echo x64 || echo "$arch")"
  dest="$out/linux-$arch"
  echo "==> $rid"
  dotnet publish Kontorfish.Api -c Release -r "$rid" --no-self-contained -o "$dest/api"
  dotnet ef migrations bundle -p Kontorfish.Api -s Kontorfish.Api --configuration Release \
    -r "$rid" -o "$dest/migrate/efbundle" --force
done

echo "==> done: $out"
