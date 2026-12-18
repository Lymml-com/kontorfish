#!/usr/bin/env bash
# The sticky PR comment with test results and coverage: one comment per PR, found by its marker and
# updated on every run.
set -euo pipefail

marker='<!-- kontorfish-ci-report -->'

usage() {
  cat >&2 <<'USAGE'
Usage:
  pr-comment.sh body --commit <sha> --run-url <url> [--part <title> <job result> <markdown file>]...
  pr-comment.sh post --repo <owner/name> --pr <number> --body-file <file>   (needs gh and GH_TOKEN)
USAGE
  exit 2
}

# A part is a job's report; without one, the job's result (`needs.<job>.result`) says why.
body() {
  local commit='' run_url='' parts=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --commit) [ $# -ge 2 ] || usage; commit="$2"; shift 2 ;;
      --run-url) [ $# -ge 2 ] || usage; run_url="$2"; shift 2 ;;
      --part) [ $# -ge 4 ] || usage; parts+=("$2" "$3" "$4"); shift 4 ;;
      *) usage ;;
    esac
  done
  [ -n "$commit" ] && [ -n "$run_url" ] || usage
  printf '%s\n## Test results and coverage\n\n' "$marker"
  set -- "${parts[@]}"
  while [ $# -gt 0 ]; do
    if [ -f "$3" ]; then
      cat "$3"
    elif [ "$2" = skipped ]; then
      printf '### %s\n\nSkipped: this PR changes nothing in its paths.\n' "$1"
    else
      printf '### %s\n\nNo results: the job ended (%s) before its tests reported.\n' "$1" "$2"
    fi
    echo
    shift 3
  done
  echo "Commit ${commit::7}, [workflow run]($run_url)."
}

# Ours = written by the workflow token's user and starting with the marker; a person quoting it doesn't count.
post() {
  local repo='' pr='' body_file='' id
  while [ $# -gt 0 ]; do
    [ $# -ge 2 ] || usage
    case "$1" in
      --repo) repo="$2" ;;
      --pr) pr="$2" ;;
      --body-file) body_file="$2" ;;
      *) usage ;;
    esac
    shift 2
  done
  [ -n "$repo" ] && [[ "$pr" =~ ^[0-9]+$ ]] && [ -f "$body_file" ] || usage
  id="$(gh api --method GET --paginate "repos/$repo/issues/$pr/comments" \
    --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id" | head -n1)"
  if [ -n "$id" ]; then
    gh api --method PATCH "repos/$repo/issues/comments/$id" -F "body=@$body_file" >/dev/null
    echo "Updated the test report comment $id."
  else
    gh api --method POST "repos/$repo/issues/$pr/comments" -F "body=@$body_file" >/dev/null
    echo "Created the test report comment."
  fi
}

[ $# -ge 1 ] || usage
cmd="$1"; shift
case "$cmd" in
  body) body "$@" ;;
  post) post "$@" ;;
  *) usage ;;
esac
