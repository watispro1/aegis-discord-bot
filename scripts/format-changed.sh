#!/usr/bin/env bash
# Prettier check for a change, as a ratchet: the repository has not been
# mass-formatted (see .prettierignore), so `npm run format:check` reports drift
# in older files. This checks only the files a change touches, and of those:
#   - every file the change adds must be formatted;
#   - a file that was already formatted at the base must stay formatted.
# Files that already drifted at the base are reported but do not fail.
#
# Usage: scripts/format-changed.sh [base-ref]   (default: origin/main)
set -euo pipefail

base="${1:-origin/main}"
prettier="node tools/lint/node_modules/prettier/bin/prettier.cjs"
supported='\.(ts|mts|cts|js|mjs|cjs|json|ya?ml|css)$'

check=()
legacy=0
while IFS= read -r file; do
  [[ "$file" =~ $supported ]] || continue
  [ -f "$file" ] || continue
  if ! git cat-file -e "$base:$file" 2>/dev/null; then
    check+=("$file")
  elif git show "$base:$file" | $prettier --check --stdin-filepath "$file" >/dev/null 2>&1; then
    check+=("$file")
  else
    legacy=$((legacy + 1))
  fi
done < <(git diff --name-only --diff-filter=ACMR "$base" HEAD)

echo "format: ${#check[@]} file(s) to check, ${legacy} touched file(s) that already drifted at ${base} skipped"
if [ "${#check[@]}" -eq 0 ]; then
  exit 0
fi
# Prettier skips files listed in .prettierignore even when they are named here.
$prettier --check "${check[@]}"
