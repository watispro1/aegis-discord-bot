#!/usr/bin/env bash
# Builds aegis-upload.zip for FadeHost's "Your code" folder: the tracked files
# at HEAD plus a fresh dist/. FadeHost installs node_modules itself on deploy.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"
out="${1:-$root/aegis-upload.zip}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

rm -rf dist
npm run build
git archive --format=tar HEAD | tar -x -C "$stage"
cp -R dist "$stage/dist"
rm -f "$out"
(cd "$stage" && zip -qr "$out" .)

files="$(unzip -Z1 "$out" | grep -vc '/$' || true)"
echo "wrote $out ($files files, $(du -h "$out" | cut -f1))"
if [ "$files" -gt 5000 ]; then
  echo "too many files for a FadeHost upload (limit 5000)" >&2
  exit 1
fi
