#!/bin/sh
# Offline tests of .claude/hooks/merge-gate.sh: which commands it denies outright, and, with a
# stand-in gh that returns canned pull request data, when it allows the one merge form.
# Run by `mise run gate`.
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
hook="$root/.claude/hooks/merge-gate.sh"
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT
failed=0
sha=1111111111111111111111111111111111111111

check() { # check allow|deny COMMAND [VAR=value for the stand-in gh ...]
    want=$1 command=$2
    shift 2
    payload=$(python3 -I -c 'import json, sys; print(json.dumps({"cwd": sys.argv[2], "tool_input": {"command": sys.argv[1]}}))' "$command" "$root")
    out=$(printf '%s' "$payload" | env PATH="$stub:$PATH" CLAUDE_PROJECT_DIR="$root" "$@" "$hook")
    status=$?
    case "$status:$out" in 0:*'"deny"'*) got=deny ;; 0:) got=allow ;; *) got="exit $status, output: $out" ;; esac
    if [ "$got" != "$want" ]; then
        echo "FAIL: wanted $want, got $got: $command $*" >&2
        failed=1
    fi
}

# The stand-in gh: a pull request into main at $sha, changing src/app.ts, approved by CodeRabbit
# with no open thread, and green checks, in a repository named after the directory gh runs in.
# Each variable below swaps one part of that.
cat >"$stub/gh" <<'EOF'
#!/bin/sh
case "$*" in
*repo\ view*) printf '{"nameWithOwner":"o/%s"}\n' "$(basename "$PWD")" ;;
*/pulls/*/files*) printf '[[{"filename":"%s"%s}]]\n' "${FILE:-src/app.ts}" "${PREV:+,\"previous_filename\":\"$PREV\"}" ;;
*check-runs*) printf '[{"check_runs":[{"name":"Gate","status":"completed","conclusion":"%s"},{"name":"CodeRabbit","status":"completed","conclusion":"success"}]}]\n' "${GATE:-success}" ;;
*graphql*) printf '{"data":{"repository":{"pullRequest":{"state":"OPEN","isDraft":false,"baseRefName":"%s","headRefOid":"1111111111111111111111111111111111111111","reviews":{"nodes":[{"state":"%s","author":{"login":"coderabbitai"},"commit":{"oid":"1111111111111111111111111111111111111111"}}]},"reviewThreads":{"pageInfo":{"hasNextPage":false},"nodes":[{"isResolved":%s}]}}}}}\n' "${BASE:-main}" "${REVIEW:-APPROVED}" "${RESOLVED:-true}" ;;
*) exit 1 ;;
esac
EOF
chmod +x "$stub/gh"

check allow 'git merge main'
check allow 'gh pr view 1 > /tmp/pr.txt'
check allow 'gh pr checks 1'
check allow 'gh pr comment 5 --body-file reply.md'
check allow 'gh pr create --title "Add the review gate" --body-file body.md'
check allow 'gh api graphql -f query="{viewer{login}}"'
check allow 'echo "$HOME"'
check deny 'grep -n "gh pr merge" CLAUDE.md'
check deny 'gh pr comment 5 -b "merge with gh pr merge 5 --squash"'
check deny "sh <<'EOF'
gh pr merge 5 --admin
EOF"
check deny "cat <<'EOF' | sh
gh pr merge 5 --admin
EOF"
check deny 'cat <<EOF
$(gh pr merge 1 --squash)
EOF'
check deny 'echo ok # a note
gh pr merge 7 --admin'
check deny 'gh pr  merge 7 --admin'
check deny 'gh pr "merge" 7 --auto'
check deny 'gh pr mer""ge 1 --squash'
check deny 'gh pr mer\ge 1 --squash'
check deny 'x=merge; gh pr $x 1 --squash'
check deny 'g""h pr $(printf me)rge 1'
check deny '>/tmp/result /usr/bin/gh pr merge 1 --squash'
check deny 'gh pr merge 1 --squash'
check deny 'gh pr merge 1 --squash --match-head-commit abc'
check deny 'gh api graphql -F query=@m.graphql'
check deny 'gh api graphql --input q.json'
check deny 'gh api graphql -f query="mutation{enablePullRequestAutoMerge(input:{})}"'
check deny 'gh alias set m "pr merge"'
check deny 'gh api -X PUT repos/o/r/pulls/1/merge'
check deny 'gh api -X POST repos/o/r/merges -f base=main -f head=feat'
check deny 'gh api graphql -f query="mutation{mergeBranch(input:{})}"'
check deny 'gh api graphql -f query="mutation{enqueuePullRequest(input:{})}"'
check deny 'g\
h pr merge 1 --admin'
check deny 'gh pr mer\
ge 1 --admin'
check deny '/opt/homebrew/bin/g[h] pr merge 1 --admin'
check deny '/usr/local/bin/g? pr merge 1 --admin'
check deny '/opt/homebrew/bin/g[h] api graphql -f query="mutation{enablePullRequestAutoMerge(input:{})}"'
check deny 'G[H] PR MERGE 1 --ADMIN'
check deny 'GH pr merge 1 --admin'
check deny 'gh pr m[e]rge 1 --admin'
check deny 'gh pr me{r,}ge 1 --admin'
check deny '/usr/local/bin/g? pr m?rge 1 --admin'
check allow 'for f in *.sh; do shellcheck "$f"; done'
check allow '[ -n "$x" ] && echo ok'
check allow 'echo {a,b} m*.txt'
check deny 'gh api graphql --inp{u,}t q.json'
check deny 'gh api graphql -F q={=,}@q.graphql'
check allow 'grep -n x .claude/hooks/merge-gate.sh scripts/git-hooks/*'
check allow 'ls Sources/* && rm -rf build/*'
check deny 'gh pr m{e..e}rge 1 --admin'
check deny '{g..g}h pr merge 1 --admin'
check allow 'echo {1..3} m*.txt'
check deny 'echo {1..3} {a..c}'  # two expanded words
check deny 'a=g; b=merg; ${a}h pr ${b}e 1 --admin'
check deny '"$a"h pr merge 1 --admin'
check deny 'echo hi
$(echo gh) pr merge 1 --admin'
check deny 'env A=1 $g pr merge 1 --admin'
check allow 'for f in *.sh; do [ -n "$f" ] && shellcheck "$f"; done'
# Fail closed: unquoted shell syntax the hook can't read near gh or a merge word denies.
check deny 'gh pr {,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,merge} 1 --squash'
check deny '/x/?? pr merge 1 --squash'
check deny '/opt/homebrew/bin/g[[:alpha:]] pr merge 1 --admin'
check deny '/opt/homebrew/opt/g?/bin/* pr merge 1 --admin'
check deny 'env {{x}=,g}h pr merge 1 --admin'
check deny 'g(h|x) pr merge 1 --admin'
check deny "printf '\\147\\150 pr merge 1 --admin\\n' | sh"
check deny '>x {g..g}h pr merge 1 --admin'
check deny '?? pr m?rge 1 --admin'
check deny 'sudo -u x /o/b/g? pr merge 1'
check deny 'sudo -u x /opt/homebrew/bin/g? pr m{e,e}rge 1 --admin'
check deny 'timeout 5 /opt/homebrew/bin/g? pr m{e,e}rge 1 --admin'
check deny 'a=g; b="h pr m"; c="erge 1 --admin"; $a$b$c'
check deny 'a=g; b="h pr m"; c="erge 1 --admin"; eval $a$b$c'
check deny 'python3.12 -c "run()" merge'
check allow 'for f in *.sh; do shellcheck "$f"; done 2>&1 | tail -5'
check allow 'sh scripts/tests/merge-gate-test.sh'
check allow 'python3 -I probe.py .claude/hooks/merge-gate.sh cases.json'
check allow '[[ -n $x ]] && echo "$x"'
check deny '{ $a$b$c; }'
check deny 'nice -n 5 $y'
check allow 'for f in *.sh; do shellcheck $f; done'
check deny '/opt/homebrew/bin/g? api graphql --input=q.json'
check deny '$(printf g)h api graphql -F query=@q.gql'
check deny '/opt/homebrew/bin/g? pr merge.x 1'
check deny "echo # '
/opt/homebrew/bin/g? pr merge 1 --admin # '"
check allow 'gh pr view 1 # why?'
check allow "gh pr list # don't"
check deny 'nice -n 5 sh -c "$x"'
check deny 'awk "BEGIN { system(\"x\") }" merge'
check allow '[ -f x ] && gh pr view 1'
check allow '{ gh pr view 1; }'
check allow 'ls *.md Sources/*.swift'
check deny 'gh release upload v1 dist/*'
check allow 'gh pr view 1 --jq ".[] | .title"'
check allow '"$HOME/bin/tool" --version 2>&1'
check allow 'cp Sources/*.swift /tmp/ && git merge --ff-only main'

merge="gh pr merge 1 --squash --match-head-commit $sha"
check allow "$merge"
check deny "gh pr merge 1 --squash --match-head-commit 2222222222222222222222222222222222222222"
check deny "$merge" BASE=release
check deny "$merge" FILE=mise.toml
check deny "$merge" FILE=.claude/settings.json
check deny "$merge" FILE=.gitleaksignore
check deny "$merge" FILE=.gitignore
check deny "$merge" FILE=mise.local.toml
check deny "$merge" FILE=.config/mise/config.toml
check deny "$merge" FILE=mise-tasks/lint
check deny "$merge" FILE=MISE.toml
check deny "$merge" FILE=.Claude/settings.json
check deny "$merge" FILE=src/.gitignore
check deny "$merge" FILE=packages/x/package.json
check deny "$merge" FILE=.npmrc
check deny "$merge" FILE=review-config.yaml PREV=.coderabbit.yaml
check allow "$merge" FILE=Sources/App.swift PREV=Sources/Old.swift
check deny "$merge" CLAUDE_PROJECT_DIR="$stub"
check deny "$merge" REVIEW=CHANGES_REQUESTED
check deny "$merge" RESOLVED=false
check deny "$merge" GATE=skipped
check allow "$merge"  # nothing above leaked into this one

[ "$failed" = 0 ] && echo "merge-gate: all cases pass"
exit "$failed"
