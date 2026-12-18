#!/usr/bin/env bash
# Tests for build/pr-comment.sh with a stand-in for the gh CLI; no network needed.
# Usage: build/pr-comment.test.sh
set -uo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pr-comment.sh"
# shellcheck source=build/test-helpers.sh
source "$(dirname "$script")/test-helpers.sh"

# --- body ---
printf '### Backend\n\nbackend results\n' >"$tmp/backend.md"
check "body: the marker, each part in order, a stand-in for a skipped part, and the run" \
  "<!-- kontorfish-ci-report -->
## Test results and coverage

### Backend

backend results

### Web

Skipped: this PR changes nothing in its paths.

Commit 0123abc, [workflow run](https://github.com/o/r/actions/runs/42)." \
  "$(bash "$script" body --commit 0123abcdef --run-url https://github.com/o/r/actions/runs/42 \
    --part Backend success "$tmp/backend.md" --part Web skipped "$tmp/web.md" 2>&1)"
check "body: a job that ended without results" "<!-- kontorfish-ci-report -->
## Test results and coverage

### Web

No results: the job ended (failure) before its tests reported.

Commit 0123abc, [workflow run](https://github.com/o/r/actions/runs/42)." \
  "$(bash "$script" body --commit 0123abcdef --run-url https://github.com/o/r/actions/runs/42 \
    --part Web failure "$tmp/web.md" 2>&1)"

# --- post ---
# The stand-in gh logs each call; GET on the comments returns $COMMENTS (what `--paginate --jq` would print).
mkdir -p "$tmp/bin"
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "gh $*" >>"$LOG"
case "$*" in
  *--method\ GET*) printf '%s' "$COMMENTS" | jq -r "$(sed -E 's/.*--jq (.*)/\1/' <<<"$*")" ;;
  *) echo '{"id": 7}' ;;
esac
STUB
chmod +x "$tmp/bin/gh"
printf 'new body\n' >"$tmp/body.md"

post() { # comments-json
  : >"$tmp/log"
  out="$(COMMENTS="$1" LOG="$tmp/log" PATH="$tmp/bin:$PATH" bash "$script" post --repo o/r --pr 5 --body-file "$tmp/body.md" 2>&1)"
  echo "rc=$? $out"
  grep -v -- '--method GET' "$tmp/log"
}

ours='{"id": 11, "user": {"login": "github-actions[bot]"}, "body": "<!-- kontorfish-ci-report -->\nold"}'
human_quote='{"id": 10, "user": {"login": "nico"}, "body": "<!-- kontorfish-ci-report -->\nquoted"}'
other_bot='{"id": 9, "user": {"login": "github-actions[bot]"}, "body": "something else"}'

check "post: creates the comment when there is none of ours" "rc=0 Created the test report comment.
gh api --method POST repos/o/r/issues/5/comments -F body=@$tmp/body.md" \
  "$(post "[$human_quote, $other_bot]")"
check "post: updates our existing comment instead of adding one" "rc=0 Updated the test report comment 11.
gh api --method PATCH repos/o/r/issues/comments/11 -F body=@$tmp/body.md" \
  "$(post "[$human_quote, $other_bot, $ours]")"

finish
