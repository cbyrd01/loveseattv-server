# shellcheck shell=sh
# Shared helpers for the Claude Code hooks. Source it; don't run it.
# Each hook reads its JSON payload from stdin once into $payload.

payload=$(cat)

# fields KEY[.KEY...]... — print one `name='value'` shell assignment per key, for eval.
# Dots in a key become underscores. Absent keys are empty; booleans are true/false.
# One python3 start per call, however many keys.
fields() {
    printf '%s' "$payload" | python3 -I -c '
import json, shlex, sys
data = json.load(sys.stdin)
for path in sys.argv[1:]:
    value = data
    for key in path.split("."):
        value = value.get(key) if isinstance(value, dict) else None
    if isinstance(value, bool):
        value = str(value).lower()
    print(path.replace(".", "_") + "=" + shlex.quote("" if value is None else str(value)))
' "$@"
}

# cd_project — cd to the top of the checkout the session works in: the payload's `cwd`
# (set it first with `fields cwd`), so a git worktree is used rather than the main checkout.
cd_project() {
    cd "${cwd:-${CLAUDE_PROJECT_DIR:-.}}" 2>/dev/null || return 1
    if top=$(git rev-parse --show-toplevel 2>/dev/null); then cd "$top" || return 1; fi
    return 0
}

# changed_files [PATHSPEC...]: the files that differ from HEAD, tracked or untracked, one per line.
# -z: git otherwise quotes non-ASCII names, which no pattern would match.
changed_files() {
    {
        git diff HEAD --name-only -z -- "$@"
        git ls-files --others --exclude-standard -z -- "$@"
    } 2>/dev/null | tr '\0' '\n' | grep . | sort -u
}

# strip_color — remove ANSI color codes from stdin.
strip_color() { sed 's/\x1b\[[0-9;]*m//g'; }
