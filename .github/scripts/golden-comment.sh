#!/usr/bin/env bash
set -euo pipefail

screens=tests/golden/screens
out=$(mktemp -d)
body="$out/body.md"
attach=()
changed=0
shown=0
drift=0

names=$( { ls rendered 2>/dev/null; git ls-tree --name-only "$BASE_SHA" "$screens/" | xargs -r -n1 basename; } | grep '\.png$' | sort -u || true)

{
  echo "<!-- golden-screens -->"
  echo "## Golden screens"
  echo
} > "$body"

rows="$out/rows.md"
: > "$rows"
for name in $names; do
  stem=${name%.png}
  before="$out/$stem--before.png"
  after="rendered/$name"
  git show "$BASE_SHA:$screens/$name" > "$before" 2>/dev/null || rm -f "$before"
  if [ -f "$after" ] && ! git cat-file -e "HEAD:$screens/$name" 2>/dev/null; then
    drift=1
  elif [ -f "$after" ] && ! cmp -s "$after" <(git show "HEAD:$screens/$name"); then
    drift=1
  fi
  if [ -f "$before" ] && [ -f "$after" ] && cmp -s "$before" "$after"; then
    continue
  fi
  changed=$((changed + 1))
  if [ "$shown" -ge 24 ]; then
    echo "| \`$stem\` | not shown | not shown |" >> "$rows"
    continue
  fi
  shown=$((shown + 1))
  cell_before="none"
  cell_after="removed"
  if [ -f "$before" ]; then
    cell_before="![$stem before](./$stem--before.png)"
    attach+=(--attach "$before")
  fi
  if [ -f "$after" ]; then
    cp "$after" "$out/$stem--after.png"
    cell_after="![$stem after](./$stem--after.png)"
    attach+=(--attach "$out/$stem--after.png")
  fi
  echo "| \`$stem\` | $cell_before | $cell_after |" >> "$rows"
done

if [ "$changed" -eq 0 ]; then
  echo "No golden changed. This PR merges as usual when all checks pass." >> "$body"
else
  {
    echo "**$changed golden(s) changed.** The owner checks the images and adds the \`golden-approved\` label to merge."
    echo
    if [ "$drift" -eq 1 ]; then
      echo "The new images are not committed yet. Commit them with:"
      echo
      echo '```sh'
      echo "gh run download $GITHUB_RUN_ID -n goldens -D $screens"
      echo '```'
      echo
    fi
    echo "| Screen | Before | After |"
    echo "| --- | --- | --- |"
    cat "$rows"
  } >> "$body"
fi

video=$(find video -name flow.webm 2>/dev/null | head -n1 || true)
if [ -n "$video" ]; then
  cp "$video" "$out/flow.webm"
  printf '\n### Main flow\n\n' >> "$body"
  attach+=(--attach "$out/flow.webm")
fi

gh pr comment "$PR" --edit-last --create-if-none --body-file "$body" "${attach[@]}"
