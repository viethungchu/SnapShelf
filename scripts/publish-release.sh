#!/usr/bin/env bash
# Prepare and publish a SnapShelf release in one command.
#
#   ./scripts/publish-release.sh 1.0.1
#   ./scripts/publish-release.sh 1.0.1 --full
#
# It switches to main, fast-forwards from origin, validates the release with a
# dry run, then bumps the version, runs the checks, commits, tags and pushes.
# Pushing the v* tag starts .github/workflows/release.yml, which builds the
# Linux and Windows packages and publishes the GitHub Release.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: ./scripts/publish-release.sh <version> [--full]

  <version>  New version in x.y.z form (must be greater than the current one),
             without a leading "v".
  --full     Also run the E2E suite locally before committing.

Example:
  ./scripts/publish-release.sh 1.0.1
EOF
}

if [[ $# -eq 0 ]]; then
  usage >&2
  exit 1
fi

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ "${1:-}" == --* ]]; then
  echo "✗ The version must be the first argument." >&2
  usage >&2
  exit 1
fi

VERSION="$1"
shift

EXTRA_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --full)
      EXTRA_ARGS+=("--full")
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "✗ Unknown option: $arg" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "✗ Version \"$VERSION\" must look like 1.2.3 (no leading \"v\")." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "▸ Switching to main and syncing with origin…"
git switch main
git pull --ff-only

echo "▸ Checking that release v$VERSION can be prepared…"
npm run release -- "$VERSION" --dry-run

echo "▸ Preparing and pushing release v$VERSION…"
npm run release -- "$VERSION" --push "${EXTRA_ARGS[@]}"

echo
echo "✓ Release v$VERSION pushed."
echo "  Actions:  https://github.com/viethungchu/SnapShelf/actions"
echo "  Releases: https://github.com/viethungchu/SnapShelf/releases"
