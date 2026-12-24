#!/usr/bin/env bash
# Tests for build/image-inputs.sh with fake image configs; no network or Docker needed.
# Usage: build/image-inputs.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/image-inputs.sh"
# shellcheck source=build/test-helpers.sh
source "$(dirname "$script")/test-helpers.sh"

aspnet=mcr.microsoft.com/dotnet/aspnet:11.0@sha256:aaaa
node=node:24-trixie-slim@sha256:bbbb
printf 'aspnet=%s\nnode=%s\n' "$aspnet" "$node" >"$tmp/bases"

# --- decide ---
echo null >"$tmp/none.json"
out="$(bash "$script" decide --current "$tmp/none.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "no current image: publish" "publish=true" "$out"

# A multi-arch image as `docker buildx imagetools inspect --format '{{json .Image}}'` prints it.
published() { # file revision aspnet node
  jq -n --arg rev "$2" --arg aspnet "$3" --arg node "$4" '
    {"org.opencontainers.image.revision": $rev,
     "com.lymml.kontorfish.base.aspnet": $aspnet,
     "com.lymml.kontorfish.base.node": $node} as $labels
    | {"linux/amd64": {config: {Labels: $labels}}, "linux/arm64": {config: {Labels: $labels}}}' >"$1"
}

published "$tmp/same.json" c1 "$aspnet" "$node"
out="$(bash "$script" decide --current "$tmp/same.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "same commit and base images: skip" "publish=false" "$out"

out="$(bash "$script" decide --current "$tmp/same.json" --commit c2 --bases "$tmp/bases" | grep '^publish=')"
check "new commit: publish" "publish=true" "$out"

published "$tmp/old-node.json" c1 "$aspnet" node:24-trixie-slim@sha256:old
out="$(bash "$script" decide --current "$tmp/old-node.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "node base image updated: publish" "publish=true" "$out"

published "$tmp/old-aspnet.json" c1 mcr.microsoft.com/dotnet/aspnet:11.0@sha256:old "$node"
out="$(bash "$script" decide --current "$tmp/old-aspnet.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "aspnet base image updated: publish" "publish=true" "$out"

# Two pushes to main in a row: the older run must not overwrite the newer image when it finishes last.
repo="$tmp/repo"
git init -q "$repo"
git -C "$repo" -c user.name=t -c user.email=t@t commit -q --allow-empty -m one
older="$(git -C "$repo" rev-parse HEAD)"
git -C "$repo" -c user.name=t -c user.email=t@t commit -q --allow-empty -m two
newer="$(git -C "$repo" rev-parse HEAD)"
published "$tmp/newer.json" "$newer" "$aspnet" "$node"
out="$(cd "$repo" && bash "$script" decide --current "$tmp/newer.json" --commit "$older" --bases "$tmp/bases" | grep '^publish=')"
check "current image is from a newer commit: skip" "publish=false" "$out"
published "$tmp/older.json" "$older" "$aspnet" "$node"
out="$(cd "$repo" && bash "$script" decide --current "$tmp/older.json" --commit "$newer" --bases "$tmp/bases" | grep '^publish=')"
check "current image is from an older commit: publish" "publish=true" "$out"

jq '{config:.["linux/amd64"].config}' "$tmp/same.json" >"$tmp/single.json"
out="$(bash "$script" decide --current "$tmp/single.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "single-platform image config is read too" "publish=false" "$out"

# --- labels ---
labels="$(bash "$script" labels --commit c1 --version 0.1.1-alpha.0.3 --source https://github.com/Lymml-com/kontorfish --bases "$tmp/bases")"
check "labels" "org.opencontainers.image.revision=c1
org.opencontainers.image.version=0.1.1-alpha.0.3
org.opencontainers.image.source=https://github.com/Lymml-com/kontorfish
org.opencontainers.image.base.name=mcr.microsoft.com/dotnet/aspnet:11.0
org.opencontainers.image.base.digest=sha256:aaaa
com.lymml.kontorfish.base.aspnet=$aspnet
com.lymml.kontorfish.base.node=$node" "$labels"

# What `labels` writes is what `decide` reads back.
jq -Rn '[inputs | capture("^(?<key>[^=]+)=(?<value>.*)$")] | from_entries | {config: {Labels: .}}' \
  <<<"$labels" >"$tmp/built.json"
out="$(bash "$script" decide --current "$tmp/built.json" --commit c1 --bases "$tmp/bases" | grep '^publish=')"
check "image with these labels, same inputs: skip" "publish=false" "$out"

# --- annotations ---
out="$(bash "$script" annotations --source https://github.com/Lymml-com/kontorfish)"
check "annotations: on the index, with description, licence and source" "index:org.opencontainers.image.description=Self-hostable app for getting your personal finances in order.
index:org.opencontainers.image.licenses=MIT
index:org.opencontainers.image.source=https://github.com/Lymml-com/kontorfish" "$out"

# --- bases ---
# A stand-in for `docker buildx imagetools inspect <ref> --format '{{json .Manifest}}'`.
mkdir -p "$tmp/bin"
cat >"$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
[ "$1 $2 $3" = "buildx imagetools inspect" ] || exit 1
case "$4" in
  mcr.microsoft.com/dotnet/aspnet:11.0) echo '{"digest":"sha256:aaaa"}' ;;
  node:24-trixie-slim) echo '{"digest":"sha256:bbbb"}' ;;
  *) echo "unexpected image $4" >&2; exit 1 ;;
esac
STUB
chmod +x "$tmp/bin/docker"
root="$(cd "$(dirname "$script")/.." && pwd)"
out="$(PATH="$tmp/bin:$PATH" bash "$script" bases --dockerfile "$root/Dockerfile")"
check "bases: aspnet and node from the Dockerfile, by digest" "aspnet=$aspnet
node=$node" "$out"

printf 'FROM node:23\n' >"$tmp/Dockerfile.unknown"
if PATH="$tmp/bin:$PATH" bash "$script" bases --dockerfile "$tmp/Dockerfile.unknown" >/dev/null 2>&1; then
  out=succeeded; else out=failed; fi
check "bases: fails when a digest can't be read" "failed" "$out"

finish
