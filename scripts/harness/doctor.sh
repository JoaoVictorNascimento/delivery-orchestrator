#!/usr/bin/env sh
# Read-only, offline prerequisite inventory. Never inspect auth or configuration values.
set -eu
root=$(git rev-parse --show-toplevel 2>/dev/null) || { echo 'FAIL: not in a Git checkout'; exit 1; }
printf 'repository: %s\n' "$root"
failed=0
for name in git python3; do
  if command -v "$name" >/dev/null 2>&1; then
    printf 'required %s: available\n' "$name"
  else
    printf 'required %s: missing\n' "$name"
    failed=1
  fi
done
for name in agent codex vibe-kanban; do
  if command -v "$name" >/dev/null 2>&1; then
    printf 'optional %s: available\n' "$name"
  else
    printf 'optional %s: missing\n' "$name"
  fi
done
if [ -L "$root/.cursor/skills" ] && [ -d "$root/.cursor/skills" ]; then
  echo 'Cursor skill pointer: resolves'
else
  echo 'Cursor skill pointer: missing or unresolved'
fi
if [ -d "$root/.agents/skills" ]; then
  echo 'Canonical skills: present'
else
  echo 'Canonical skills: missing'
  failed=1
fi
exit "$failed"
