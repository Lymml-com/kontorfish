#!/usr/bin/env bash
# The image's place in the registry (ghcr.io, ADR 0009) and the tags already published there.
# Reads GITHUB_REPOSITORY; `tags` also GITHUB_ACTOR and GITHUB_TOKEN (packages: read).
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage:
  registry.sh image   prints image=<registry>/<repository>, the format of $GITHUB_OUTPUT
  registry.sh tags    prints the image's published tags, one per line
USAGE
  exit 2
}

registry=ghcr.io
# Image names must be lower case; GitHub owner and repository names may not be.
repository="$(tr '[:upper:]' '[:lower:]' <<<"${GITHUB_REPOSITORY:?}")"

tags() {
  local token tmp url status next
  token="$(curl -fsS -u "${GITHUB_ACTOR:?}:${GITHUB_TOKEN:?}" \
    "https://$registry/token?service=$registry&scope=repository:$repository:pull" | jq -er .token)"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN
  url="https://$registry/v2/$repository/tags/list?n=1000"
  while [ -n "$url" ]; do
    status="$(curl -sS -o "$tmp/page.json" -D "$tmp/headers" -w '%{http_code}' \
      -H "Authorization: Bearer $token" "$url")"
    case "$status" in
      200) jq -r '.tags // [] | .[]' "$tmp/page.json" ;;
      404) echo "No image published yet." >&2; return ;;
      # Unknown tags must not count as "none": an exact version could be overwritten.
      *) echo "error: listing the registry tags failed (HTTP $status)" >&2; cat "$tmp/page.json" >&2; return 1 ;;
    esac
    next="$(sed -n 's/^[Ll]ink: *<\([^>]*\)>; *rel="next".*/\1/p' "$tmp/headers" | tr -d '\r')"
    case "$next" in
      '') url='' ;;
      http*) url="$next" ;;
      *) url="https://$registry$next" ;;
    esac
  done
}

[ $# -eq 1 ] || usage
case "$1" in
  image) echo "image=$registry/$repository" ;;
  tags) tags ;;
  *) usage ;;
esac
