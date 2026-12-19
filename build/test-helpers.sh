# shellcheck shell=bash
# Shared by the build/*.test.sh scripts: source it, call `check` per case and `finish` at the end.
# Gives each run a scratch directory in $tmp, removed on exit.

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1"; echo "  expected: $2"; echo "  actual:   $3"
    failures=$((failures + 1))
  fi
}

finish() {
  echo
  if [ "$failures" -eq 0 ]; then echo "all passed"; else echo "$failures failed"; exit 1; fi
}
