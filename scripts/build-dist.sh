#!/usr/bin/env bash
# Builds what people install: the plugin folder as committed at <ref> (HEAD by
# default), without the files only its development needs (tests/, and evals/
# once there is one). Uncommitted and ignored files are left out. The release
# workflow publishes the result to the `dist` branch, which the marketplace
# installs from; CI builds it on every change and validates it.
#
# Usage: scripts/build-dist.sh <empty output folder> [ref]
set -euo pipefail

out="${1:?usage: scripts/build-dist.sh <output folder> [ref]}"
ref="${2:-HEAD}"
root="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$out"
# A git worktree's own `.git` file may be there: the release builds into one.
if [ -n "$(ls -A "$out" | grep -vx '.git' || true)" ]; then
  echo "build-dist: $out is not empty" >&2
  exit 1
fi

git -C "$root" archive --format=tar "$ref:plugin/agent-team" | tar -x -C "$out"
rm -rf "$out/tests" "$out/evals"
# The plugin is published without the repo around it: ship the license with it.
git -C "$root" show "$ref:LICENSE" > "$out/LICENSE"
