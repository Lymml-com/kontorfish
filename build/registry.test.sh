#!/usr/bin/env bash
# Tests for build/registry.sh with a stand-in for curl; no network needed.
# Usage: build/registry.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/registry.sh"
# shellcheck source=build/test-helpers.sh
source "$(dirname "$script")/test-helpers.sh"

export GITHUB_REPOSITORY=Lymml-com/Kontorfish GITHUB_ACTOR=bot GITHUB_TOKEN=secret

# --- image ---
check "image name: ghcr.io and the repository in lower case" "image=ghcr.io/lymml-com/kontorfish" \
  "$(bash "$script" image)"

# --- tags ---
# A stand-in for ghcr's token and tag-list endpoints. $SCENARIO picks the registry's answers:
# paged (two pages, relative next link), absolute (next link with host), missing (404), error (500).
mkdir -p "$tmp/bin"
cat >"$tmp/bin/curl" <<'STUB'
#!/usr/bin/env bash
body=/dev/stdout headers=/dev/null user="" auth="" format="" url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) body="$2"; shift 2 ;;
    -D) headers="$2"; shift 2 ;;
    -u) user="$2"; shift 2 ;;
    -H) auth="$2"; shift 2 ;;
    -w) format="$2"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
list=https://ghcr.io/v2/lymml-com/kontorfish/tags/list
respond() { # status body [link]
  printf 'HTTP/2 %s\r\n' "$1" >"$headers"
  [ -z "${3:-}" ] || printf 'link: <%s>; rel="next"\r\n' "$3" >>"$headers"
  printf '%s' "$2" >"$body"
  [ -z "$format" ] || printf '%s' "$1"
}
case "$url" in
  "https://ghcr.io/token?service=ghcr.io&scope=repository:lymml-com/kontorfish:pull")
    [ "$user" = bot:secret ] || exit 22
    echo '{"token":"t0k"}'; exit 0 ;;
esac
[ "$auth" = "Authorization: Bearer t0k" ] || { respond 401 '{}'; exit 0; }
case "$SCENARIO:$url" in
  paged:"$list?n=1000") respond 200 '{"tags":["0.1.0","0.1"]}' "/v2/lymml-com/kontorfish/tags/list?last=0.1&n=1000" ;;
  absolute:"$list?n=1000") respond 200 '{"tags":["0.1.0","0.1"]}' "$list?last=0.1&n=1000" ;;
  paged:"$list?last=0.1&n=1000" | absolute:"$list?last=0.1&n=1000") respond 200 '{"tags":["latest","nightly"]}' ;;
  missing:*) respond 404 '{"errors":[{"code":"NAME_UNKNOWN"}]}' ;;
  error:*) respond 500 '{"errors":[{"code":"UNKNOWN"}]}' ;;
  *) echo "unexpected request $SCENARIO $url" >&2; exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/curl"
tags() { SCENARIO="$1" PATH="$tmp/bin:$PATH" bash "$script" tags 2>/dev/null; echo "rc=$?"; }

check "tags: every page, following relative next links" "0.1.0
0.1
latest
nightly
rc=0" "$(tags paged)"
check "tags: next links with a host" "0.1.0
0.1
latest
nightly
rc=0" "$(tags absolute)"
check "tags: no image published yet" "rc=0" "$(tags missing)"
check "tags: any other answer fails, so no published version looks absent" "rc=1" "$(tags error)"

finish
