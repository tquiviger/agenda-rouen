#!/usr/bin/env bash
# Vercel "Ignored Build Step": exit 0 skips the build, exit 1 runs it.
# Every build runs the data pipeline (Gemini quota) and counts against Vercel's daily deployment limit,
# so a branch pushed before its pull request exists is not built. Production (merges, the cron's
# Deploy Hook) always builds. Opening a PR does not trigger a build: push to the branch after opening it.
if [ "$VERCEL_ENV" = "production" ]; then
  echo "Production build"
  exit 1
fi
if [ -n "$VERCEL_GIT_PULL_REQUEST_ID" ]; then
  echo "Preview build for PR #$VERCEL_GIT_PULL_REQUEST_ID"
  exit 1
fi
echo "Branch ${VERCEL_GIT_COMMIT_REF:-?} has no pull request: build skipped"
exit 0
