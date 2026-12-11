#!/usr/bin/env bash
# Prints a release's notes: the commits since the previous release tag (each subject in bold with its message
# below it, as Tasker's and games-service's release notes), a comparison link, and "Verified at release": what the
# deploy's own check of the published site saw. Run by deploy-pages.yml after that check; render it locally with
# stub values:
#   TAG=v2026.12.11.1 SERVED=2026.12.11.1 PAGE_CODE=200 TERMS_CODE=200 CHECKED_AT=2026-12-11T21:00:00Z \
#   GITHUB_RUN_ID=1 GITHUB_REPOSITORY=klaushofrichter/smartbox-editor scripts/release-notes.sh
set -euo pipefail
: "${TAG:?}" "${SERVED:?}" "${PAGE_CODE:?}" "${TERMS_CODE:?}" "${CHECKED_AT:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_REPOSITORY:?}"
SITE="${SITE:-https://klaushofrichter.github.io/smartbox-editor/}"
SERVER="${GITHUB_SERVER_URL:-https://github.com}"
cd "$(dirname "$0")/.."

# PREV: the previous release, by default the newest tag but this one (set it to render an older release's notes again).
prev=${PREV:-$(git tag --list 'v*' --sort=-creatordate | grep -vx "$TAG" | head -1 || true)}

# Every commit since the previous release, oldest first: its subject in bold with its message below it. The
# Co-Authored-By, Claude-Session and Signed-off-by lines (in any capitalisation) and merge commits are left out.
# Commits that change what visitors get (the app's source and pages) come first, then documentation and development.
range=${prev:+$prev..}HEAD
section() { # $1 = title, $2 = "app" or "other"
  local out="" sha kind subject body
  while read -r sha; do
    [ -n "$sha" ] || continue
    if git diff-tree --no-commit-id --name-only -r "$sha" | grep -qE '^(src/|public/|index\.html$|terms\.html$|TERMS\.md$)'; then kind=app; else kind=other; fi
    [ "$kind" = "$2" ] || continue
    subject=$(git log -1 --format=%s "$sha")
    body=$(git log -1 --format=%b "$sha" | grep -viE '^(Co-Authored-By|Claude-Session|Signed-off-by):' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}' || true)
    out+="- **${subject}**"$'\n'
    if [ -n "$body" ]; then out+=$(printf '%s\n' "$body" | sed -e 's/^/  /' -e 's/^  $//')$'\n'; fi
  done < <(if [ -n "$prev" ]; then git log --no-merges --reverse --format=%H "$range"; else git log --no-merges --reverse --format=%H -n 50 HEAD; fi)
  if [ -n "$out" ]; then printf '### %s\n\n%s\n' "$1" "$out"; fi
  return 0
}
section "Changes to the editor" app
section "Documentation and development" other
if [ -n "$prev" ]; then
  printf '[Compare %s...%s](%s/%s/compare/%s...%s)\n' "$prev" "$TAG" "$SERVER" "$GITHUB_REPOSITORY" "$prev" "$TAG"
else
  printf 'First release.\n'
fi
printf '\n### Verified at release\n\n'
printf -- '- `GET %s` -> %s, version `%s` in the page, matching the build this run made\n' "$SITE" "$PAGE_CODE" "$SERVED"
printf -- '- `GET %sterms.html` -> %s\n' "$SITE" "$TERMS_CODE"
printf -- '- Not checked at release: a real pedal. What is verified on hardware is listed in the app under About\n'
printf -- '- Checked at %s by [run %s](%s/%s/actions/runs/%s)\n' "$CHECKED_AT" "$GITHUB_RUN_ID" "$SERVER" "$GITHUB_REPOSITORY" "$GITHUB_RUN_ID"
