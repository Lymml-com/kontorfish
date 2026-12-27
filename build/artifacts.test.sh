#!/usr/bin/env bash
# Tests for build/artifacts.sh's version handling, with stand-ins for npm, npx and dotnet in a throwaway
# copy of the repository layout; nothing is built.
# Usage: build/artifacts.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/artifacts.sh"
# shellcheck source=build/test-helpers.sh
source "$(dirname "$script")/test-helpers.sh"

root="$tmp/repo"
mkdir -p "$root/build" "$root/web" "$root/backend" "$tmp/bin"
cp "$script" "$root/build/"
# Each .NET build logs the version it was given; MinVer's answer for the commit is 0.3.1-alpha.0.2.
cat >"$tmp/bin/dotnet" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  tool) ;;
  minver) echo minver >>"$LOG"; echo 0.3.1-alpha.0.2 ;;
  publish | ef) echo "$1 ${MinVerVersionOverride:-unset}" >>"$LOG" ;;
  *) echo "unexpected: dotnet $*" >&2; exit 1 ;;
esac
STUB
printf '#!/usr/bin/env bash\n' >"$tmp/bin/npm"
printf '#!/usr/bin/env bash\nmkdir -p dist/apps/web\n' >"$tmp/bin/npx"
chmod +x "$tmp/bin/"*

build() { # [MinVerVersionOverride]
  : >"$tmp/log"
  env ${1:+MinVerVersionOverride="$1"} LOG="$tmp/log" PATH="$tmp/bin:$PATH" \
    bash "$root/build/artifacts.sh" amd64 arm64 >"$tmp/out" 2>&1
  echo "rc=$?"
}

check "MinVer's version: the build succeeds" "rc=0" "$(build)"
check "MinVer's version: written to artifacts/version" "0.3.1-alpha.0.2" "$(cat "$root/artifacts/version")"
check "MinVer's version: printed" "==> version 0.3.1-alpha.0.2" "$(grep '^==> version' "$tmp/out")"
check "MinVer's version: asked once, then every .NET build uses it" "minver
publish 0.3.1-alpha.0.2
publish 0.3.1-alpha.0.2
ef 0.3.1-alpha.0.2
publish 0.3.1-alpha.0.2
publish 0.3.1-alpha.0.2
ef 0.3.1-alpha.0.2" "$(cat "$tmp/log")"

check "given version: the build succeeds" "rc=0" "$(build 1.2.0)"
check "given version: written to artifacts/version" "1.2.0" "$(cat "$root/artifacts/version")"
check "given version: MinVer isn't asked, every .NET build uses it" "publish 1.2.0
publish 1.2.0
ef 1.2.0
publish 1.2.0
publish 1.2.0
ef 1.2.0" "$(cat "$tmp/log")"

finish
