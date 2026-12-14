#!/bin/sh
# Stop: if TypeScript changed since HEAD, it must still typecheck and lint. Skipped when nothing
# it reads changed since the last stop that passed. The full gate (mise run gate: the container
# gate with the tests, the runtime image and the host checks) runs in CI.
# shellcheck disable=SC2154 # eval "$(fields ...)" sets the variables it names
. "$(dirname "$0")/lib.sh"

eval "$(fields cwd stop_hook_active)"
[ "$stop_hook_active" = true ] && exit 0
cd_project || exit 0
[ -x node_modules/.bin/tsc ] || exit 0

set -- src test '*.ts' tsconfig.json biome.json package.json
untracked=$(git ls-files --others --exclude-standard -z -- "$@" 2>/dev/null | tr '\0' '\n')
[ -n "$(changed_files "$@")" ] || exit 0

stamp="$(git rev-parse --git-dir)/claude-stop-gate"
state=$({
    git rev-parse HEAD
    git diff HEAD --no-ext-diff -- "$@"
    printf '%s\n' "$untracked" | grep . | tr '\n' '\0' | xargs -0 -r shasum
} 2>/dev/null | shasum)
[ "$state" = "$(cat "$stamp" 2>/dev/null)" ] && exit 0

fail() {
    printf '%s\n' "$2" | strip_color | tail -40 >&2
    echo "$1; fix it before stopping." >&2
    exit 2
}
output=$(node_modules/.bin/tsc --noEmit 2>&1) || fail "Typecheck fails" "$output"
output=$(node_modules/.bin/biome check --colors=off . 2>&1) || fail "Lint fails" "$output"
printf '%s\n' "$state" >"$stamp" || true
exit 0
