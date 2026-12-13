#!/bin/sh
# PreToolUse (Bash): Claude merges a pull request only once it has been reviewed (CLAUDE.md,
# Merging). The ruleset on main is the real enforcement (CodeRabbit's approval of the latest push
# and the required checks, no bypass); this hook is a second layer that says why a merge isn't
# ready. Any gh (or shell-wrapped gh) command that could merge is denied unless it is exactly
# `gh pr merge <number> --squash --match-head-commit <sha>` and, on that head commit: the Gate
# succeeded, CodeRabbit's check completed, no other check failed, CodeRabbit approved that exact
# commit, no review thread is open, and the PR doesn't touch the guardrails (those wait for the
# maintainer).
payload=$(cat)
case "$payload" in *merge* | *alias* | *graphql*) ;; *) exit 0 ;; esac

# Fails closed: once the command may be a merge, anything that goes wrong denies it.
printf '%s' "$payload" | python3 -I -c '
import json, os, re, shlex, subprocess, sys

GUARDRAILS = re.compile(r"^(\.claude/|scripts/git-hooks/|\.github/|\.coderabbit\.yaml$|\.gitleaks)")
WRAPPERS = {"sh", "bash", "zsh", "env", "eval", "exec", "command", "xargs", "nohup", "time"}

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

HEREDOC = re.compile(r"<<-?\s*([\x27\"]?)(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(?=\n|$)", re.S)

def risky(cmd):
    """Whether any simple command in cmd is gh (or a shell wrapper around gh) touching merges."""
    # A heredoc body is data, unless a shell reads it as commands.
    cmd = HEREDOC.sub(lambda h: h.group(0) if re.search(r"\b(sh|bash|zsh)\b[^\n]*$",
                      cmd[:h.start()].rsplit("\n", 1)[-1]) else "<<" + h.group(2), cmd)
    try:
        lexer = shlex.shlex(cmd.replace("\n", " ; "), posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        tokens = list(lexer)
    except ValueError:  # unbalanced quotes, e.g. a heredoc: fall back to a line scan
        return any(re.search(r"(^|[;&|(\s])gh\s+(pr|api|alias)\b.*merge", l) for l in cmd.splitlines())
    segment = []
    for tok in tokens + [";"]:
        if tok and set(tok) <= set(";&|()<>"):
            if segment:
                while segment and re.fullmatch(r"\w+=.*", segment[0]):  # VAR=value prefixes
                    segment = segment[1:]
                words = segment or [""]
                text = " ".join(words)
                if words[0] == "gh" and (words[1:3] == ["pr", "merge"] or words[1:2] == ["alias"]
                        or (words[1:2] == ["api"] and re.search(r"merge|=@|--input", text, re.I))):
                    return True
                if words[0] in WRAPPERS and re.search(r"\bgh\b", text) and "merge" in text:
                    return True
            segment = []
        else:
            segment.append(tok)
    return False

data = json.load(sys.stdin)
cmd = data["tool_input"]["command"].strip()
m = re.fullmatch(r"gh pr merge (\d+) --squash --match-head-commit ([0-9a-f]{40})", cmd)
if not m:
    if risky(cmd):
        decide("merge with exactly: gh pr merge <number> --squash --match-head-commit <head sha>")
    decide()
os.chdir(data.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR", "."))

query = """query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){
  pullRequest(number:$number){state isDraft headRefOid
    files(first:100){pageInfo{hasNextPage} nodes{path}}
    reviews(last:50){nodes{state author{login} commit{oid}}}
    reviewThreads(first:100){pageInfo{hasNextPage} nodes{isResolved}}}}}"""
pr = gh("api", "graphql", "-f", "query=" + query, "-F", "owner={owner}", "-F", "repo={repo}",
        "-F", "number=" + m.group(1))["data"]["repository"]["pullRequest"]
if pr["state"] != "OPEN" or pr["isDraft"]:
    decide("the pull request is not open and ready")
sha = pr["headRefOid"]
if m.group(2) != sha:
    decide(f"the head is {sha}, not the commit named in --match-head-commit")
files = pr["files"]
touched = [f["path"] for f in files["nodes"] if GUARDRAILS.match(f["path"])]
if files["pageInfo"]["hasNextPage"] or touched:
    which = touched[:5] or "over 100 files"
    decide(f"it changes the guardrails ({which}): the maintainer merges it")

pages = gh("api", "--paginate", "--slurp", f"repos/{{owner}}/{{repo}}/commits/{sha}/check-runs")
runs = [r for page in pages for r in page["check_runs"]]
def outcome(name):
    named = [r for r in runs if r["name"] == name]
    return (named[0]["status"], named[0]["conclusion"]) if named else (None, None)
gate = outcome("Gate")
if gate != ("completed", "success"):
    decide(f"the Gate has not succeeded on {sha[:7]} ({gate})")
if outcome("CodeRabbit")[0] != "completed":
    decide(f"CodeRabbit has not reviewed {sha[:7]}: comment a line holding only @coderabbitai review")
not_green = [r["name"] for r in runs if r["status"] != "completed"
             or r["conclusion"] not in ("success", "neutral", "skipped")]
if not_green:
    decide(f"checks not green on {sha[:7]}: {not_green}")

verdicts = [r for r in pr["reviews"]["nodes"] if (r["author"] or {}).get("login") in
            ("coderabbitai", "coderabbitai[bot]") and r["state"] in ("APPROVED", "CHANGES_REQUESTED")]
if not verdicts or verdicts[-1]["state"] != "APPROVED" or verdicts[-1]["commit"]["oid"] != sha:
    decide(f"CodeRabbit has not approved {sha[:7]}: answer its findings and push, or wait for "
           "the maintainer")

threads = pr["reviewThreads"]
if threads["pageInfo"]["hasNextPage"] or any(not t["isResolved"] for t in threads["nodes"]):
    decide("review threads are still open; resolve or answer each")
decide()
' || echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"merge gate: the check itself failed"}}'
