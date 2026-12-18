#!/usr/bin/env bash
# Turns test results and coverage into Markdown for job summaries and the PR comment, GitHub annotations
# for failed tests, and the coverage gate.
#   CTRF:   what xunit v3 writes with --report-xunit-ctrf (backend)
#   Vitest: Vitest's `json` reporter output (web)
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage:
  test-report.sh results --title <title> [--ctrf <suite> <file>]... [--vitest <suite> <file>]...
  test-report.sh coverage (--cobertura <file> | --vitest-summary <file>) --min <percent>
  test-report.sh gate (--cobertura <file> | --vitest-summary <file>) --min <percent>
  test-report.sh annotations --ctrf <file>
USAGE
  exit 2
}

# Each *_counts prints "passed failed skipped", then one Markdown line per failed test.
ctrf_counts() {
  jq -r '.results | (.summary | "\(.passed) \(.failed) \(.skipped + .pending + .other)"),
    (.tests[] | select(.status == "failed") | "`\(.name)`")' "$1"
}

# Test files that failed before running any test (an import error, say) count as one failed test each.
vitest_counts() {
  jq -r --arg cwd "$PWD/" '
    [.testResults[] | select(.status == "failed" and (.assertionResults | length) == 0)] as $broken
    | "\(.numPassedTests) \(.numFailedTests + ($broken | length)) \(.numPendingTests + .numTodoTests)",
      (.testResults[].assertionResults[] | select(.status == "failed") | "`\(.fullName)`"),
      ($broken[] | "`\(.name | ltrimstr($cwd))` (did not load)")' "$1"
}

results() {
  local title='' rows='' failed='' suite file format counts names
  while [ $# -gt 0 ]; do
    case "$1" in
      --title) [ $# -ge 2 ] || usage; title="$2"; shift 2 ;;
      --ctrf | --vitest) [ $# -ge 3 ] || usage; format="${1#--}" suite="$2" file="$3"; shift 3
        if [ ! -f "$file" ]; then
          rows+="| $suite | did not run | | |"$'\n'
          continue
        fi
        counts="$("${format}_counts" "$file")"
        read -r p f s <<<"$(head -n1 <<<"$counts")"
        rows+="| $suite | $p | $f | $s |"$'\n'
        while IFS= read -r names; do
          [ -n "$names" ] && failed+="- $suite: $names"$'\n'
        done < <(tail -n +2 <<<"$counts")
        ;;
      *) usage ;;
    esac
  done
  [ -n "$title" ] || usage
  printf '### %s\n\n| Suite | Passed | Failed | Skipped |\n| --- | ---: | ---: | ---: |\n%s' "$title" "$rows"
  if [ -n "$failed" ]; then printf '\nFailed tests:\n%s' "$failed"; fi
}

# Reads --cobertura/--vitest-summary and --min into $file, $covered, $total and $min; $found is false
# if the coverage file doesn't exist.
coverage_args() {
  covered=0 total=0 min='' file='' format='' found=false
  while [ $# -gt 0 ]; do
    [ $# -ge 2 ] || usage
    case "$1" in
      --cobertura | --vitest-summary) file="$2"; format="$1" ;;
      --min) min="$2" ;;
      *) usage ;;
    esac
    shift 2
  done
  [[ -n "$format" && "$min" =~ ^[0-9]+$ ]] || usage
  [ -f "$file" ] || return 0
  found=true
  case "$format" in
    --cobertura)
      local root
      root="$(grep -m1 -o '<coverage [^>]*>' "$file")"
      covered="$(sed -E 's/.* lines-covered="([0-9]+)".*/\1/' <<<"$root")"
      total="$(sed -E 's/.* lines-valid="([0-9]+)".*/\1/' <<<"$root")"
      ;;
    --vitest-summary) read -r covered total < <(jq -r '.total.lines | "\(.covered) \(.total)"' "$file") ;;
  esac
  [[ "$covered" =~ ^[0-9]+$ && "$total" =~ ^[0-9]+$ ]] || { echo "error: no line counts in $file" >&2; exit 1; }
}

# The percentage with one decimal, truncated: 79.99% shows as 79.9%, never as a passing-looking 80.0%.
percent() { if [ "$total" -eq 0 ]; then echo 0; else echo "$((covered * 1000 / total / 10)).$((covered * 1000 / total % 10))"; fi; }
meets_min() { [ $((covered * 100)) -ge $((min * total)) ] && [ "$total" -gt 0 ]; }

coverage() {
  coverage_args "$@"
  if [ "$found" = false ]; then
    echo "**Line coverage:** not measured (minimum $min%)."
  elif meets_min; then
    echo "**Line coverage: $(percent)%** ($covered of $total lines; minimum $min%)"
  else
    echo "**Line coverage: $(percent)%** ($covered of $total lines) is below the minimum of $min%."
  fi
}

gate() {
  coverage_args "$@"
  if [ "$found" = false ]; then
    echo "::error title=No coverage::No coverage file $file, so line coverage can't be checked against the minimum of $min%."
    exit 1
  elif meets_min; then
    echo "Line coverage $(percent)% meets the minimum of $min%."
  else
    echo "::error title=Coverage below the minimum::Line coverage $(percent)% ($covered of $total lines) is below the minimum of $min%."
    exit 1
  fi
}

# GitHub workflow commands: https://docs.github.com/actions/reference/workflow-commands-for-github-actions
annotations() {
  [ $# -eq 2 ] && [ "$1" = --ctrf ] || usage
  [ -f "$2" ] || return 0
  jq -r --arg root "${GITHUB_WORKSPACE:-$PWD}/" '
    def data: gsub("%"; "%25") | gsub("\r"; "%0D") | gsub("\n"; "%0A");
    def prop: data | gsub(":"; "%3A") | gsub(","; "%2C");
    .results.tests[] | select(.status == "failed")
    | [ (if .filePath then "file=\(.filePath | ltrimstr($root) | prop)" else empty end),
        (if .filePath and .line then "line=\(.line)" else empty end),
        "title=\("Failed test \(.name)" | prop)" ] as $props
    | "::error \($props | join(","))::\(.message // "" | data)"' "$2"
}

[ $# -ge 1 ] || usage
cmd="$1"; shift
case "$cmd" in
  results) results "$@" ;;
  coverage) coverage "$@" ;;
  gate) gate "$@" ;;
  annotations) annotations "$@" ;;
  *) usage ;;
esac
