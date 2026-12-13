#!/bin/sh
# PostToolUse (Edit|Write|MultiEdit): format and lint an edited TypeScript, JavaScript or JSON
# file with Biome. Exit 2 with the remaining violations on stderr so Claude sees and fixes them.
. "$(dirname "$0")/lib.sh"

# Most payloads name no such file: skip the JSON parse unless one could.
case "$payload" in *'.ts"'* | *'.mts"'* | *'.js"'* | *'.mjs"'* | *'.json"'*) ;; *) exit 0 ;; esac
eval "$(fields cwd tool_input.file_path)"
file=$tool_input_file_path
case "$file" in
    *.ts | *.mts | *.js | *.mjs | *.json) ;;
    *) exit 0 ;;
esac
[ -f "$file" ] || exit 0
cd_project || exit 0
# Only the project's own files: a scratch file elsewhere isn't held to its rules.
case "$file" in "$PWD"/*) ;; *) exit 0 ;; esac
[ -x node_modules/.bin/biome ] || exit 0

node_modules/.bin/biome check --write --no-errors-on-unmatched "$file" >/dev/null 2>&1
if ! lint=$(node_modules/.bin/biome check --no-errors-on-unmatched --colors=off "$file" 2>&1); then
    printf '%s\n' "$lint" | strip_color >&2
    exit 2
fi
