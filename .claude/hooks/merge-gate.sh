#!/bin/sh
# PreToolUse (Bash): catches a slip, such as merging a pull request before it was reviewed. It is
# not a sandbox and doesn't try to read every way the shell could spell a merge; main's ruleset
# and the maintainer's auto-mode rules cover the rest (CLAUDE.md, Merging).
#
# Commands that plainly merge (gh pr merge, or gh api with a merge endpoint or mutation) are
# denied, except exactly `gh pr merge <number> --squash --match-head-commit <sha>`, allowed when,
# for that pull request into main: the head is that sha, the Gate succeeded, no check failed,
# CodeRabbit approved that commit, no review thread is open, and no guardrail or Gate-defining
# file changed (those wait for the maintainer). Anything that goes wrong in the check denies.
payload=$(cat)
case "$payload" in
    *gh*merge* | *gh*Merge*) ;;
    *) exit 0 ;;
esac

# shellcheck disable=SC2016 # the Python program is one literal string
printf '%s' "$payload" | python3 -I -c '
import json, os, re, subprocess, sys

GUARDRAIL = re.compile(r"^(\.claude|scripts|\.github)/|^(\.coderabbit\.yaml|\.gitleaks\.toml|\.gitleaksignore"
                       r"|mise\.toml|mise\.lock|package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|tsconfig\.json"
                       r"|vitest\.config\.ts|knip\.json|docs/writing-style\.md|Dockerfile|\.dockerignore)$"
                       r"|(^|/)(biome\.jsonc?|\.swiftlint\.ya?ml|\.swift-format|\.shellcheckrc|\.editorconfig)$")
MERGES = re.compile(r"\bgh\s+pr\s+merge\b|\bgh\s+api\b.*(/merges?\b|mergepullrequest|automerge|enqueuepullrequest)",
                    re.I | re.S)

def decide(reason=None):
    if reason:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
            "permissionDecision": "deny", "permissionDecisionReason": "merge gate: " + reason}}))
    sys.exit(0)

def gh(*args):
    out = subprocess.run(["gh", *args], capture_output=True, text=True)
    if out.returncode:
        decide("gh failed: " + out.stderr.strip()[:200])
    return json.loads(out.stdout)

data = json.load(sys.stdin)
cmd = data["tool_input"]["command"].strip()
m = re.fullmatch(r"gh pr merge (\d+) --squash --match-head-commit ([0-9a-f]{40})", cmd)
if not m:
    if MERGES.search(cmd):
        decide("merge only with exactly gh pr merge <number> --squash --match-head-commit <head sha>, "
               "as a command on its own (no pipe, redirect or second command)")
    decide()
os.chdir(data.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR", "."))

query = """query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){
  pullRequest(number:$number){state isDraft baseRefName headRefOid
    files(first:100){pageInfo{hasNextPage} nodes{path}}
    reviews(last:50){nodes{state author{login} commit{oid}}}
    reviewThreads(first:100){pageInfo{hasNextPage} nodes{isResolved}}}}}"""
pr = gh("api", "graphql", "-f", "query=" + query, "-F", "owner={owner}", "-F", "repo={repo}",
        "-F", "number=" + m.group(1))["data"]["repository"]["pullRequest"]
if pr["state"] != "OPEN" or pr["isDraft"] or pr["baseRefName"] != "main":
    decide("the pull request is not open, ready and into main")
sha = pr["headRefOid"]
if m.group(2) != sha:
    decide(f"the head is {sha}, not the commit named in --match-head-commit")
files = pr["files"]
touched = [f["path"] for f in files["nodes"] if GUARDRAIL.search(f["path"])]
if files["pageInfo"]["hasNextPage"] or touched:
    which = touched[:5] or "over 100 files"
    decide(f"it changes the guardrails or the Gate ({which}): the maintainer merges it")

pages = gh("api", "--paginate", "--slurp", f"repos/{{owner}}/{{repo}}/commits/{sha}/check-runs")
runs = [r for page in pages for r in page["check_runs"]]
if not any(r["name"] == "Gate" and r["conclusion"] == "success" for r in runs):
    decide(f"the Gate has not succeeded on {sha[:7]}")
not_green = [r["name"] for r in runs if r["status"] != "completed"
             or r["conclusion"] not in ("success", "neutral", "skipped")]
if not_green:
    decide(f"checks not green on {sha[:7]}: {not_green}")

verdicts = [r for r in pr["reviews"]["nodes"] if (r["author"] or {}).get("login") in
            ("coderabbitai", "coderabbitai[bot]") and r["state"] in ("APPROVED", "CHANGES_REQUESTED")]
if not verdicts or verdicts[-1]["state"] != "APPROVED" or verdicts[-1]["commit"]["oid"] != sha:
    decide(f"CodeRabbit has not approved {sha[:7]}: answer its findings and push, or ask the maintainer")
threads = pr["reviewThreads"]
if threads["pageInfo"]["hasNextPage"] or any(not t["isResolved"] for t in threads["nodes"]):
    decide("review threads are still open: answer each, then resolve it")
decide()
' || echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"merge gate: the check itself failed"}}'
