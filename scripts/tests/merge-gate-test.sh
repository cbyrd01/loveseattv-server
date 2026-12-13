#!/bin/sh
# Offline tests of .claude/hooks/merge-gate.sh's command parsing: what it lets through and what it
# denies before asking GitHub anything. Run by `mise run gate`.
set -u
hook="$(cd "$(dirname "$0")/../.." && pwd)/.claude/hooks/merge-gate.sh"
failed=0

check() { # check allow|deny COMMAND
    payload=$(python3 -I -c 'import json, sys; print(json.dumps({"cwd": ".", "tool_input": {"command": sys.argv[1]}}))' "$2")
    if printf '%s' "$payload" | "$hook" | grep -q '"deny"'; then got=deny; else got=allow; fi
    if [ "$got" != "$1" ]; then
        echo "FAIL: wanted $1, got $got: $2" >&2
        failed=1
    fi
}

check allow 'grep -n "gh pr merge" CLAUDE.md'
check allow "git commit -q -F - <<'EOF'
Don't merge yet: use gh pr merge 5 --squash later
EOF"
check allow 'gh pr comment 5 -b "merge with gh pr merge 5 --squash"'
check allow 'git merge main'
check allow 'gh pr view 1'
check allow 'gh api graphql -f query="{viewer{login}}"'
check deny "sh <<'EOF'
gh pr merge 5 --admin
EOF"
check deny 'gh pr  merge 7 --admin'
check deny 'gh pr "merge" 7 --auto'
check deny 'sh -c "gh pr merge 1 --squash"'
check deny 'FOO=1 gh pr merge 1 --squash'
check deny 'echo ok && gh pr merge 2 --admin'
check deny 'gh pr merge 1 --squash'
check deny 'gh api graphql -F query=@m.graphql'
check deny 'gh alias set m "pr merge"'
check deny 'gh api -X PUT repos/o/r/pulls/1/merge'

[ "$failed" = 0 ] && echo "merge-gate: all cases pass"
exit "$failed"
