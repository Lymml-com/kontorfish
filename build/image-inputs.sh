#!/usr/bin/env bash
# The image's metadata: OCI labels, which record the inputs it is built from (commit and base-image
# digests), and annotations; and the decision whether a new build differs from a published image (ADR 0009).
set -euo pipefail

# Prefix of the labels that record the base-image digests.
label_prefix=com.lymml.kontorfish

usage() {
  cat >&2 <<'USAGE'
Usage:
  image-inputs.sh bases [--dockerfile <file>]
  image-inputs.sh labels --commit <sha> --version <version> --source <url> --bases <file>
  image-inputs.sh annotations --source <url>
  image-inputs.sh decide --current <file> --commit <sha> --bases <file>
USAGE
  exit 2
}

decide() {
  local current="" commit="" bases=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --current) current="$2"; shift 2 ;;
      --commit) commit="$2"; shift 2 ;;
      --bases) bases="$2"; shift 2 ;;
      *) usage ;;
    esac
  done
  [ -n "$current" ] && [ -n "$commit" ] && [ -n "$bases" ] || usage

  local labels
  labels="$(current_labels "$current")"
  if [ -z "$labels" ] || [ "$labels" = "{}" ]; then
    result true "no current image to compare with"
    return
  fi
  local revision
  revision="$(jq -r '.["org.opencontainers.image.revision"] // ""' <<<"$labels")"
  if [ "$revision" != "$commit" ]; then
    # A run that finishes after a newer one must not replace its image.
    if [ -n "$revision" ] && git merge-base --is-ancestor "$commit" "$revision" 2>/dev/null; then
      result false "the current image is built from a newer commit ($revision)"
      return
    fi
    result true "commit changed: ${revision:-none} -> $commit"
    return
  fi

  local name ref old
  while IFS='=' read -r name ref; do
    old="$(jq -r --arg k "$label_prefix.base.$name" '.[$k] // ""' <<<"$labels")"
    if [ "$old" != "$ref" ]; then
      result true "base image $name changed: ${old:-none} -> $ref"
      return
    fi
  done <"$bases"
  result false "commit and base images are unchanged"
}

result() { # publish reason
  echo "publish=$1"
  echo "reason=$2"
}

# The labels of an image, from `docker buildx imagetools inspect --format '{{json .Image}}'` output
# (one config, or one per platform). Prints {} when there is no image (empty file or null).
current_labels() {
  jq -c 'if . == null then {}
         elif has("config") then .config.Labels // {}
         else [.[] | .config.Labels // empty] | first // {} end' "$1" 2>/dev/null || echo '{}'
}

labels() {
  local commit="" version="" source="" bases=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --commit) commit="$2"; shift 2 ;;
      --version) version="$2"; shift 2 ;;
      --source) source="$2"; shift 2 ;;
      --bases) bases="$2"; shift 2 ;;
      *) usage ;;
    esac
  done
  [ -n "$commit" ] && [ -n "$version" ] && [ -n "$source" ] && [ -n "$bases" ] || usage

  echo "org.opencontainers.image.revision=$commit"
  echo "org.opencontainers.image.version=$version"
  echo "org.opencontainers.image.source=$source"
  local name ref
  # The runtime stage's base image also gets the standard OCI base labels.
  while IFS='=' read -r name ref; do
    if [ "$name" = aspnet ]; then
      echo "org.opencontainers.image.base.name=${ref%@*}"
      echo "org.opencontainers.image.base.digest=${ref#*@}"
    fi
  done <"$bases"
  while IFS='=' read -r name ref; do
    echo "$label_prefix.base.$name=$ref"
  done <"$bases"
}

# `index:` puts them on the multi-arch index, where GitHub reads the package's description; without it,
# buildx annotates only the platform manifests.
annotations() {
  local source=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --source) source="$2"; shift 2 ;;
      *) usage ;;
    esac
  done
  [ -n "$source" ] || usage

  echo "index:org.opencontainers.image.description=Self-hostable app for getting your personal finances in order."
  echo "index:org.opencontainers.image.licenses=MIT"
  echo "index:org.opencontainers.image.source=$source"
}

# The aspnet and node images the Dockerfile builds from, with the digest each tag points to now:
# one line per image, `<name>=<image>@<digest>` (the format --bases reads).
bases() {
  local dockerfile
  dockerfile="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/Dockerfile"
  while [ $# -gt 0 ]; do
    case "$1" in
      --dockerfile) dockerfile="$2"; shift 2 ;;
      *) usage ;;
    esac
  done

  local image name digest
  while read -r image; do
    name="${image%%:*}"
    name="${name##*/}"
    case "$name" in aspnet | node) ;; *) continue ;; esac
    digest="$(docker buildx imagetools inspect "$image" --format '{{json .Manifest}}' | jq -er .digest)"
    echo "$name=$image@$digest"
  done < <(from_images "$dockerfile") | sort
}

# The images of the Dockerfile's FROM lines, with the global ARG defaults filled in.
from_images() {
  awk '
    toupper($1) == "ARG" && !seen_from {
      for (i = 2; i <= NF; i++) if ((eq = index($i, "=")) > 0) args[substr($i, 1, eq - 1)] = substr($i, eq + 1)
    }
    toupper($1) == "FROM" {
      seen_from = 1
      image = ($2 ~ /^--platform=/) ? $3 : $2
      for (k in args) {
        ref = "${" k "}"
        while ((at = index(image, ref)) > 0)
          image = substr(image, 1, at - 1) args[k] substr(image, at + length(ref))
      }
      print image
    }' "$1"
}

[ $# -gt 0 ] || usage
cmd="$1"; shift
case "$cmd" in
  bases) bases "$@" ;;
  labels) labels "$@" ;;
  annotations) annotations "$@" ;;
  decide) decide "$@" ;;
  *) usage ;;
esac
