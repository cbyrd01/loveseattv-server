#!/bin/sh
# Stop: when the working tree changes code, configuration or tooling but no documentation
# (README.md, docs/, CLAUDE.md or other Markdown), ask Claude once to update the docs or to say
# why none change. A second stop with the same changes passes.
# The variables named in each `eval "$(fields ...)"` are set there.
# shellcheck source=lib.sh disable=SC2154
. "$(dirname "$0")/lib.sh"

eval "$(fields cwd stop_hook_active)"
[ "$stop_hook_active" = true ] && exit 0
cd_project || exit 0

changed=$( (
    git diff HEAD --name-only 2>/dev/null
    git ls-files --others --exclude-standard 2>/dev/null
) | sort -u)
[ -n "$changed" ] || exit 0
# The docs changed too: nothing to remind.
printf '%s\n' "$changed" | grep -Eq '\.md$|^docs/' && exit 0
# Tests, lockfiles, the guardrails and CI don't change what a user or contributor reads.
needs=$(printf '%s\n' "$changed" |
    grep -Ev '(^|/)(test|tests|Tests)/|\.test\.ts$|Tests?\.swift$|(^|/)(pnpm-lock\.yaml|mise\.lock|Package\.resolved)$|^\.claude/|^\.github/|^scripts/tests/' || true)
[ -n "$needs" ] || exit 0

stamp="$(git rev-parse --git-dir)/claude-docs-check"
state=$({
    git rev-parse HEAD
    printf '%s\n' "$needs" | tr '\n' '\0' | xargs -0 shasum
} 2>/dev/null | shasum)
[ "$(cat "$stamp" 2>/dev/null)" = "$state" ] && exit 0
printf '%s\n' "$state" >"$stamp"
{
    echo "Docs check: these files changed, but README.md, docs/ and CLAUDE.md did not:"
    printf '%s\n' "$needs" | head -20 | sed 's/^/  /'
    echo "If the change alters what a user or contributor does or sees (setup, configuration,"
    echo "commands, the API, behaviour, architecture), update README.md, docs/ or CLAUDE.md now,"
    echo "following docs/writing-style.md. A structural change also updates"
    echo "docs/architecture/workspace.dsl once it exists. If nothing needs documenting, say so in"
    echo "one line; the next stop passes."
} >&2
exit 2
