#!/usr/bin/env bash
# CNB has its own history. Reuse the source tree and leave out the vendored references.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=https://cnb.cool/mimibestapi/micode.git
branch=${1:-main}
source=$(git rev-parse --verify "HEAD^{commit}")
tree=$(git ls-tree "$source" | awk -F '\t' '$2 != ".repos"' | git mktree)
parent=$(git ls-remote --heads "$repo" "refs/heads/$branch" | cut -f1)
if [[ -n "$parent" ]]; then
  git fetch --quiet --no-tags --no-write-fetch-head "$repo" "$parent"
  if [[ $(git rev-parse "$parent^{tree}") == "$tree" ]]; then
    echo "CNB $branch already has the source from $source."
    exit 0
  fi
else
  git fetch --quiet --no-tags "$repo" main
  parent=$(git rev-parse FETCH_HEAD)
fi
commit=$(git commit-tree "$tree" -p "$parent" -m "MI Code source at $source")
git push "$repo" "$commit:refs/heads/$branch"
