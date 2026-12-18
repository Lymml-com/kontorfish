#!/usr/bin/env bash
# Release rules from ADR 0009: which git tags are releases, which commits may be released, and which
# image tags a release pushes.
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage:
  release.sh version <git tag>
  release.sh on-release-branch <commit>
  release.sh tags --version <version> --existing <file with one registry tag per line>

Output is key=value lines, the format of $GITHUB_OUTPUT.
USAGE
  exit 2
}

version() {
  [ $# -eq 1 ] || usage
  # SemVer 2.0.0 without build metadata, which an image tag can't hold.
  local num='(0|[1-9][0-9]*)' ident='(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)'
  local re="^v$num\\.$num\\.$num(-$ident(\\.$ident)*)?\$"
  if [[ ! "$1" =~ $re ]]; then
    echo "error: '$1' is not a release tag (vMAJOR.MINOR.PATCH[-PRERELEASE])" >&2
    exit 1
  fi
  local v="${1#v}"
  echo "version=$v"
  if [[ "$v" == *-* ]]; then echo "prerelease=true"; else echo "prerelease=false"; fi
}

# Releases come from main or a maintenance branch (release/<major>.x). Reads the origin branches, so the
# checkout needs them (fetch-depth: 0).
on_release_branch() {
  [ $# -eq 1 ] || usage
  local prefix=refs/remotes/origin/ branches
  branches="$(git for-each-ref --contains "$1" --format='%(refname)' "${prefix}main" "${prefix}release/*" 2>/dev/null \
    | sed "s|^$prefix||" | tr '\n' ' ' | sed 's/ $//')" || true
  if [ -z "$branches" ]; then
    echo "error: $1 is not on main or a release/* branch" >&2
    exit 1
  fi
  echo "branches=$branches"
}

# Is <version> at least as high as every stable X.Y.Z tag in <file> that starts with <prefix>?
is_highest_in_range() {
  local top
  top="$( (grep -E '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' "$2" || true; echo "$1") \
    | grep -E "^${3//./\\.}" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n1)"
  [ "$top" = "$1" ]
}

tags() {
  local version="" existing=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --version) version="$2"; shift 2 ;;
      --existing) existing="$2"; shift 2 ;;
      *) usage ;;
    esac
  done
  [ -n "$version" ] && [ -n "$existing" ] || usage
  # Release tags are immutable: a published version is never rebuilt.
  if grep -qxF -- "$version" "$existing"; then
    echo "error: $version is already published; release a new version instead" >&2
    exit 1
  fi
  if [[ "$version" == *-* ]]; then
    printf 'tags=%s\nlatest=false\n' "$version"
    return
  fi
  local major minor out latest=false
  IFS=. read -r major minor _ <<<"$version"
  out="$version"
  # A floating tag moves only if no published stable version in its range is higher, so a patch on a
  # release/* branch doesn't move it backwards.
  if is_highest_in_range "$version" "$existing" "$major.$minor."; then out+=" $major.$minor"; fi
  # During 0.x every minor may break, so there is no `0` to pin.
  if [ "$major" != 0 ] && is_highest_in_range "$version" "$existing" "$major."; then out+=" $major"; fi
  if is_highest_in_range "$version" "$existing" ""; then out+=" latest"; latest=true; fi
  printf 'tags=%s\nlatest=%s\n' "$out" "$latest"
}

[ $# -gt 0 ] || usage
cmd="$1"; shift
case "$cmd" in
  version) version "$@" ;;
  on-release-branch) on_release_branch "$@" ;;
  tags) tags "$@" ;;
  *) usage ;;
esac
