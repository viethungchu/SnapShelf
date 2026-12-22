#!/usr/bin/env bash
# Publish the wiki/ folder in this repository to the GitHub wiki.
#
#   ./scripts/publish-wiki.sh
#
# GitHub does not provide an API to create the first wiki page. Before this
# script can push, the wiki must be initialized once in the web UI:
#   https://github.com/viethungchu/SnapShelf/wiki  ->  Create the first page
# After that, this script clones the wiki repo, replaces its content with the
# files from wiki/ (pages + images) and pushes.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WIKI_REMOTE="${WIKI_REMOTE:-git@github.com:viethungchu/SnapShelf.wiki.git}"
SOURCE_DIR="$ROOT/wiki"

if [[ ! -f "$SOURCE_DIR/Home.md" ]]; then
  echo "✗ $SOURCE_DIR/Home.md is missing." >&2
  exit 1
fi

if ! git ls-remote "$WIKI_REMOTE" HEAD >/dev/null 2>&1; then
  cat >&2 <<EOF
✗ The GitHub wiki repository is not available yet:
    $WIKI_REMOTE

GitHub creates the wiki repository only after a first page is created in the
web UI. Do this once:
  1. Open https://github.com/viethungchu/SnapShelf/wiki
  2. Click "Create the first page" and save any placeholder title/content.
  3. Run this script again to replace it with wiki/Home.md and the other pages.
EOF
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "▸ Cloning wiki repository…"
git clone --quiet "$WIKI_REMOTE" "$TMP_DIR/wiki"

echo "▸ Copying wiki pages and images…"
find "$TMP_DIR/wiki" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$SOURCE_DIR/." "$TMP_DIR/wiki/"

cd "$TMP_DIR/wiki"
git add -A
if git diff --cached --quiet; then
  echo "✓ Wiki is already up to date."
  exit 0
fi

PAGE_COUNT="$(find . -maxdepth 1 -name '*.md' | wc -l | tr -d ' ')"
git commit -m "Update wiki (${PAGE_COUNT} pages from main)"
git push origin HEAD

echo
echo "✓ Wiki published: https://github.com/viethungchu/SnapShelf/wiki"
