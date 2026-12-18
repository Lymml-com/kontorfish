#!/usr/bin/env bash
# Tests for build/release.sh with fake tags and a throwaway git repo; no network or Docker needed.
# Usage: build/release.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/release.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: $2"; echo "  actual:   $3"; failures=$((failures + 1)); fi
}

# --- version ---
check "stable tag" "version=1.2.3
prerelease=false" "$(bash "$script" version v1.2.3 2>&1)"
check "pre-release tag" "version=0.2.0-rc.1
prerelease=true" "$(bash "$script" version v0.2.0-rc.1 2>&1)"
check "pre-release with several identifiers" "version=1.0.0-beta.x-7.11
prerelease=true" "$(bash "$script" version v1.0.0-beta.x-7.11 2>&1)"

# Not SemVer, or not usable as an image tag (`+` is not allowed there).
for tag in 1.2.3 v1.2 v1.2.3.4 v01.2.3 v1.02.3 v1.2.03 v1.2.3-rc.01 v1.2.3- v1.2.3-rc..1 v1.2.3+build.5 \
  vX.Y.Z v1.2.3-rc_1 "v1.2.3 " ""; do
  out="$(bash "$script" version "$tag" 2>/dev/null)"; rc=$?
  check "rejects '$tag'" "1:" "$rc:$out"
done

# --- on-release-branch ---
# An origin with main, a maintenance branch and other branches, cloned the way CI checks out (all branches).
git() { command git -c user.name=t -c user.email=t@t -c init.defaultBranch=main "$@"; }
origin="$tmp/origin"
git init -q "$origin"
commit() { git -C "$origin" commit -q --allow-empty -m "$1"; git -C "$origin" rev-parse HEAD; }
on_main="$(commit one)"
git -C "$origin" checkout -q -b release/1.x
on_release="$(commit fix)"
git -C "$origin" checkout -q -b feature/x main
on_feature="$(commit wip)"
git -C "$origin" checkout -q -b release-notes main
on_lookalike="$(commit notes)"
git -C "$origin" checkout -q -b mainline main
on_mainline="$(commit notes2)"
git -C "$origin" checkout -q main
git clone -q "$origin" "$tmp/clone"

branch_check() { (cd "$tmp/clone" && bash "$script" on-release-branch "$1" 2>/dev/null); echo "rc=$?"; }
check "commit on main" "branches=main release/1.x
rc=0" "$(branch_check "$on_main")"
check "commit only on release/1.x" "branches=release/1.x
rc=0" "$(branch_check "$on_release")"
check "commit only on a feature branch" "rc=1" "$(branch_check "$on_feature")"
check "release-notes is not a release branch" "rc=1" "$(branch_check "$on_lookalike")"
check "mainline is not main" "rc=1" "$(branch_check "$on_mainline")"
check "unknown commit" "rc=1" "$(branch_check 0000000000000000000000000000000000000000)"

# --- tags ---
tags() { # version, then the tags already in the registry
  local version="$1"; shift
  printf '%s\n' "$@" >"$tmp/existing"
  bash "$script" tags --version "$version" --existing "$tmp/existing" 2>/dev/null; echo "rc=$?"
}
check "first stable release" "tags=1.2.3 1.2 1 latest
rc=0" "$(tags 1.2.3)"
check "0.x: no major tag" "tags=0.1.0 0.1 latest
rc=0" "$(tags 0.1.0)"
check "pre-release: only its exact tag" "tags=0.2.0-rc.1
rc=0" "$(tags 0.2.0-rc.1 0.1.0 0.1 latest)"
check "exact version already published: refuse" "rc=1" "$(tags 0.1.0 edge 0.1.0 0.1 latest)"
check "exact pre-release already published: refuse" "rc=1" "$(tags 0.2.0-rc.1 0.2.0-rc.1)"
check "a pre-release of the same version doesn't block it" "tags=0.2.0 0.2 latest
rc=0" "$(tags 0.2.0 0.2.0-rc.1 0.1.0 0.1 latest)"

# Floating tags move only if this is the highest version in their range.
published=(1.4.0 1.4 1 2.0.0 2.0 2 latest edge sha-abc1234)
check "patch of an older major: moves X.Y and X, not latest" "tags=1.4.1 1.4 1
rc=0" "$(tags 1.4.1 "${published[@]}")"
check "patch of an older minor: moves only X.Y" "tags=1.3.5 1.3
rc=0" "$(tags 1.3.5 1.3.4 "${published[@]}")"
check "new highest version: moves everything" "tags=2.1.0 2.1 2 latest
rc=0" "$(tags 2.1.0 "${published[@]}")"
check "versions compare numerically, not as text" "tags=1.10.0 1.10 1 latest
rc=0" "$(tags 1.10.0 1.9.0 1.9 1 latest)"
check "0.x patch below a 1.x release: moves only 0.Y" "tags=0.3.1 0.3
rc=0" "$(tags 0.3.1 0.3.0 0.3 latest 1.0.0 1.0 1)"
check "pre-releases, edge and sha tags don't count" "tags=1.5.0 1.5 1 latest
rc=0" "$(tags 1.5.0 1.4.0 2.0.0-rc.1 3.0.0-alpha edge sha-abc1234 latest)"

echo
if [ "$failures" -eq 0 ]; then echo "all passed"; else echo "$failures failed"; exit 1; fi
