#!/bin/sh
# PostToolUse (Edit|Write|MultiEdit): format and lint the edited file, so a violation is caught
# at the edit that made it: TypeScript, JavaScript and JSON with Biome; shell with shfmt and ShellCheck; workflows with zizmor.
# Exit 2 with the remaining violations on stderr so Claude sees and fixes them. A linter that
# isn't installed is skipped here (`mise run gate` still runs it).
# The variables named in each `eval "$(fields ...)"` are set there.
# shellcheck source=lib.sh disable=SC2154
. "$(dirname "$0")/lib.sh"

# Most payloads name no such file: skip the JSON parse unless one could.
case "$payload" in
    *'.ts"'* | *'.mts"'* | *'.js"'* | *'.mjs"'* | *'.json"'* | *'.sh"'* | *git-hooks/* | *workflows/*) ;;
    *) exit 0 ;;
esac
eval "$(fields cwd tool_input.file_path)"
file=$tool_input_file_path
[ -f "$file" ] || exit 0
cd_project || exit 0
# Only the project's own files: a scratch file elsewhere isn't held to its rules.
case "$file" in "$PWD"/*) ;; *) exit 0 ;; esac
has() { command -v "$1" >/dev/null 2>&1; }

status=0
case "$file" in
    *.ts | *.mts | *.js | *.mjs | *.json)
        [ -x node_modules/.bin/biome ] || exit 0
        node_modules/.bin/biome check --write --no-errors-on-unmatched "$file" >/dev/null 2>&1
        lint=$(node_modules/.bin/biome check --error-on-warnings --no-errors-on-unmatched --colors=off "$file" 2>&1) || status=$?
        ;;
    "$PWD"/.github/workflows/*)
        has zizmor || exit 0
        lint=$(zizmor --offline --no-progress "$file" 2>&1) || status=$?
        ;;
    *.sh | "$PWD"/scripts/git-hooks/*)
        has shellcheck && has shfmt || exit 0
        shfmt -w "$file" >/dev/null 2>&1
        lint=$(shellcheck "$file" 2>&1) || status=$?
        ;;
    *) exit 0 ;;
esac
[ "$status" = 0 ] && exit 0
printf '%s\n' "$lint" | strip_color >&2
exit 2
