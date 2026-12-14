#!/bin/sh
# Offline tests of .claude/hooks/docs-check.sh, in a throwaway git repository.
# Run by `mise run gate`.
set -u
hook="$(cd "$(dirname "$0")/../.." && pwd)/.claude/hooks/docs-check.sh"
repo=$(mktemp -d "${TMPDIR:-/tmp}/docs-check-test.XXXXXX")
trap 'rm -rf "$repo"' EXIT
failed=0
git -C "$repo" init -q
git -C "$repo" -c user.name=test -c user.email=test@example.invalid commit -q --allow-empty -m init

check() { # check EXIT DESCRIPTION
    printf '{"cwd": "%s", "stop_hook_active": false}' "$repo" | "$hook" 2>/dev/null
    got=$?
    if [ "$got" != "$1" ]; then
        echo "FAIL: wanted exit $1, got $got: $2" >&2
        failed=1
    fi
}

check 0 "nothing changed"
mkdir -p "$repo/src" && echo 'export const a = 1;' >"$repo/src/a.ts"
check 2 "code changed without docs"
check 0 "the same change at the next stop"
echo 'export const a = 2;' >"$repo/src/a.ts"
check 2 "a further code change"
mkdir -p "$repo/docs" && echo '# A' >"$repo/docs/a.md"
check 0 "the docs changed too"
rm -rf "$repo/src" "$repo/docs"
mkdir -p "$repo/test" && echo 'x' >"$repo/test/a.test.ts"
check 0 "only tests changed"

[ "$failed" = 0 ] && echo "docs-check: all cases pass"
exit "$failed"
