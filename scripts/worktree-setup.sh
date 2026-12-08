#!/usr/bin/env bash
# Prepares a git worktree from the main checkout. Run it from the worktree root.
# Env files are symlinked, never copied, so secrets live in one place.
# Generated data is copied so `npm run dev` works without `npm run data` (Gemini quota).
set -euo pipefail

main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
here="$(git rev-parse --show-toplevel)"
if [ "$main" = "$here" ]; then
  echo "worktree-setup: run this from a worktree, not the main checkout" >&2
  exit 1
fi

for env in "$main"/.env*; do
  name="$(basename "$env")"
  [ "$name" = ".env.example" ] && continue
  [ -e "$env" ] && ln -sfn "$env" "$here/$name"
done

mkdir -p "$here/public"
for path in data public/events.json public/img; do
  if [ -e "$here/$path" ]; then
    continue
  elif [ -e "$main/$path" ]; then
    cp -R "$main/$path" "$here/$path"
  else
    echo "worktree-setup: $path missing in the main checkout, skipped" >&2
  fi
done

npm ci
