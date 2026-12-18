#!/usr/bin/env bash
# Tests for build/test-report.sh with hand-written result and coverage files; nothing is built or run.
# Usage: build/test-report.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/test-report.sh"
# shellcheck source=build/test-helpers.sh
source "$(dirname "$script")/test-helpers.sh"

# A CTRF report (what xunit v3 writes with --report-xunit-ctrf) with one failed and one skipped test.
cat >"$tmp/unit.ctrf.json" <<'JSON'
{"results": {"summary": {"tests": 4, "passed": 2, "failed": 1, "skipped": 1, "pending": 0, "other": 0},
 "tests": [
  {"name": "Tests.A.Passes", "status": "passed"},
  {"name": "Tests.A.AlsoPasses", "status": "passed"},
  {"name": "Tests.B.Fails", "status": "failed", "message": "Assert.Equal() Failure: Values differ\nExpected: 1\nActual:   2",
   "filePath": "/work/repo/backend/Tests/B.cs", "line": 12},
  {"name": "Tests.B.Skipped", "status": "skipped", "message": "not yet"}
 ]}}
JSON
cat >"$tmp/green.ctrf.json" <<'JSON'
{"results": {"summary": {"tests": 3, "passed": 3, "failed": 0, "skipped": 0, "pending": 0, "other": 0},
 "tests": [{"name": "X.One", "status": "passed"}, {"name": "X.Two", "status": "passed"}, {"name": "X.Three", "status": "passed"}]}}
JSON

# --- results ---
check "results: a table row per suite, then the failed tests" "### Backend

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Unit | 2 | 1 | 1 |
| Integration | 3 | 0 | 0 |

Failed tests:
- Unit: \`Tests.B.Fails\`" \
  "$(bash "$script" results --title Backend --ctrf Unit "$tmp/unit.ctrf.json" --ctrf Integration "$tmp/green.ctrf.json" 2>&1)"

# Vitest's json reporter: a failed test, a skipped and a todo test, and a test file that failed to load.
mkdir -p "$tmp/web"
cat >"$tmp/web/vitest.json" <<JSON
{"numTotalTests": 5, "numPassedTests": 2, "numFailedTests": 1, "numPendingTests": 1, "numTodoTests": 1,
 "testResults": [
  {"name": "$tmp/web/libs/a.spec.ts", "status": "failed", "message": "", "assertionResults": [
    {"fullName": "store loads", "status": "passed"},
    {"fullName": "store shows errors", "status": "failed", "failureMessages": ["expected 1 to be 2"]},
    {"fullName": "store retries", "status": "pending"},
    {"fullName": "store caches", "status": "todo"}]},
  {"name": "$tmp/web/apps/b.spec.ts", "status": "passed", "message": "", "assertionResults": [
    {"fullName": "app starts", "status": "passed"}]},
  {"name": "$tmp/web/apps/broken.spec.ts", "status": "failed", "message": "Failed to load url ./missing",
   "assertionResults": []}
 ]}
JSON

check "results: Vitest JSON, with test files that failed to load as failed tests" "### Web

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Unit | 2 | 2 | 2 |

Failed tests:
- Unit: \`store shows errors\`
- Unit: \`apps/broken.spec.ts\` (did not load)" \
  "$(cd "$tmp/web" && bash "$script" results --title Web --vitest Unit vitest.json 2>&1)"

check "results: a suite without a results file did not run" "### Backend

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Unit | 3 | 0 | 0 |
| Integration | did not run | | |" \
  "$(bash "$script" results --title Backend --ctrf Unit "$tmp/green.ctrf.json" --ctrf Integration "$tmp/missing.json" 2>&1)"

# --- coverage ---
cobertura() { # lines-covered lines-valid
  printf '<?xml version="1.0" encoding="utf-8"?>\n<coverage line-rate="0.5" branch-rate="1" version="1.9" lines-covered="%s" lines-valid="%s" branches-covered="0" branches-valid="0">\n  <packages />\n</coverage>\n' "$1" "$2"
}
cobertura 437 545 >"$tmp/above.xml"   # 80.18%
cobertura 7999 10000 >"$tmp/below.xml" # 79.99%, which must not be shown rounded up to 80%

check "coverage: Cobertura above the minimum" "**Line coverage: 80.1%** (437 of 545 lines; minimum 80%)" \
  "$(bash "$script" coverage --cobertura "$tmp/above.xml" --min 80 2>&1)"
check "coverage: Cobertura below the minimum, truncated rather than rounded" \
  "**Line coverage: 79.9%** (7999 of 10000 lines) is below the minimum of 80%." \
  "$(bash "$script" coverage --cobertura "$tmp/below.xml" --min 80 2>&1)"
# Vitest's json-summary coverage reporter.
echo '{"total": {"lines": {"total": 78, "covered": 24, "skipped": 0, "pct": 30.76}}}' >"$tmp/coverage-summary.json"
check "coverage: Vitest summary" "**Line coverage: 30.7%** (24 of 78 lines; minimum 30%)" \
  "$(bash "$script" coverage --vitest-summary "$tmp/coverage-summary.json" --min 30 2>&1)"
check "coverage: no coverage file (a test suite failed or didn't run)" "**Line coverage:** not measured (minimum 30%)." \
  "$(bash "$script" coverage --vitest-summary "$tmp/missing.json" --min 30 2>&1)"
# --- gate ---
gate() { out="$(bash "$script" gate "$@" 2>&1)"; echo "rc=$? $out"; }
check "gate: passes at or above the minimum" "rc=0 Line coverage 80.1% meets the minimum of 80%." \
  "$(gate --cobertura "$tmp/above.xml" --min 80)"
check "gate: fails below the minimum, with an error annotation" \
  "rc=1 ::error title=Coverage below the minimum::Line coverage 79.9% (7999 of 10000 lines) is below the minimum of 80%." \
  "$(gate --cobertura "$tmp/below.xml" --min 80)"
check "gate: fails without a coverage file" \
  "rc=1 ::error title=No coverage::No coverage file $tmp/missing.xml, so line coverage can't be checked against the minimum of 80%." \
  "$(gate --cobertura "$tmp/missing.xml" --min 80)"
# --- annotations ---
cat >"$tmp/nofile.ctrf.json" <<'JSON'
{"results": {"summary": {"tests": 1, "passed": 0, "failed": 1, "skipped": 0, "pending": 0, "other": 0},
 "tests": [{"name": "Tests.C.Fails, 100%: really", "status": "failed", "message": "50% off\r\nnext"}]}}
JSON
check "annotations: an error per failed test at its file and line, relative to the workspace" \
  "::error file=backend/Tests/B.cs,line=12,title=Failed test Tests.B.Fails::Assert.Equal() Failure: Values differ%0AExpected: 1%0AActual:   2" \
  "$(GITHUB_WORKSPACE=/work/repo bash "$script" annotations --ctrf "$tmp/unit.ctrf.json" 2>&1)"
check "annotations: without a file, and with workflow-command characters escaped" \
  "::error title=Failed test Tests.C.Fails%2C 100%25%3A really::50%25 off%0D%0Anext" \
  "$(GITHUB_WORKSPACE=/work/repo bash "$script" annotations --ctrf "$tmp/nofile.ctrf.json" 2>&1)"
check "annotations: nothing for a passing or missing report" "" \
  "$(bash "$script" annotations --ctrf "$tmp/green.ctrf.json" 2>&1; bash "$script" annotations --ctrf "$tmp/missing.json" 2>&1)"

finish
