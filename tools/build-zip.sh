#!/usr/bin/env bash
# Builds the release zip from a list of what ships. Everything else (site, docs, tools) stays out.
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-outrider-outpost.zip}"
rm -f "$out"
# From the last commit, so nothing uncommitted or untracked can slip in.
git archive --format=zip -o "$out" HEAD module.json scripts styles lang data assets packs LICENSE README.md
