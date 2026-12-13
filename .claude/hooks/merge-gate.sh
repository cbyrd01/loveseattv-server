#!/bin/sh
# PreToolUse (Bash): Claude merges a pull request only once it has been reviewed (CLAUDE.md,
# Merging). The ruleset on main is the real enforcement (the required checks and CodeRabbit's
# approval of the latest push, no bypass); this hook is a second layer against slips, not a
# sandbox: a determined program can always reach GitHub some other way.
#
# The command is read in lower case with quoting resolved, and the hook fails closed: it never
# works out what the shell would expand. Denied: gh together with merge, enqueue, alias, @file,
# --input or an expansion; gh next to any word the shell expands (an unquoted glob, brace or
# (a|b) group, or an expansion); and, in any simple command, such a word next to a merge word, two
# such words, a command word built from an unquoted expansion, or a shell or interpreter next to
# such a word or in a command that mentions a merge word. A glob for files with an extension
# (*.swift) counts only next to gh or a merge word. Beyond what the hook can see: a script file run
# by name, and text an interpreter builds or decodes as it runs; the interpreter list is best
# effort. Every Bash command starts Python for this (about 20 ms). Put text that must say such
# things in a file (--body-file).
# The one exception is exactly `gh pr merge <number> --squash --match-head-commit <sha>`, allowed when,
# for that pull request into main: the head is that sha, the Gate succeeded, CodeRabbit's check
# completed, no other check failed, CodeRabbit approved that commit, no review thread is open, and
# no guardrail or Gate-defining file changed or was renamed away (those wait for the maintainer),
# and the command runs in this project's repository. Anything that goes wrong denies.
# shellcheck disable=SC2016
python3 -I -c '
import json, os, re, subprocess, sys

GUARDRAIL_DIRS = (".claude/", "scripts/", ".github/")
# .gitignore too: Biome and Knip read it to decide which files they check.
# Matched by name in any directory: a nested config or manifest applies to its directory.
GUARDRAIL_FILES = {".coderabbit.yaml", ".gitleaks.toml", ".gitleaksignore", ".gitignore", ".swift-format", ".npmrc",
                   "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "biome.json",
                   "tsconfig.json", "vitest.config.ts"}
# Every file mise reads its configuration from: mise.toml, mise.local.toml, .mise.toml,
# mise/config.toml, .config/mise/..., mise.lock and .tool-versions, in any directory.
MISE = re.compile(r"(^|/)(\.?mise[-./]|\.config/mise|\.tool-versions$)")
GH = re.compile(r"\bgh\b")
MENTION = re.compile(r"merge|enqueue|alias|=@|--input")
MERGE_CAPABLE = re.compile(MENTION.pattern + r"|[$`]")
DOLLAR = re.compile(r"[$`]")
# Words that come before the command word of a simple command.
LEADERS = {"!", "{", "do", "then", "else", "elif", "if", "while", "until", "time", "env", "command",
           "exec", "nohup", "nice", "sudo", "xargs", "timeout", "stdbuf", "doas", "caffeinate"}
# Leaders that run the words after them, after options whose values the hook cannot tell apart.
WRAPPERS = LEADERS - {"!", "{", "do", "then", "else", "elif", "if", "while", "until"}
ASSIGNMENT = re.compile(r"[a-z_][a-z0-9_]*=.*")
# Shells and interpreters that run text they are given. Best effort: the list is not complete.
INTERPRETER = re.compile(r"(sh|bash|zsh|dash|ksh|fish|eval|source|python[\d.]*|perl[\d.]*|ruby[\d.]*"
                         r"|node|bun|deno|php|osascript|awk|gawk)")
PLAIN = re.compile(r"[^\s\\\x27\"`$()?*\[{<>;&|]+")  # characters the shell takes as they are
FILE = re.compile(r"\.[a-z0-9]{1,5}$")  # a name with an extension, such as *.swift: never gh or merge
# A path or a file name, such as .claude/hooks/merge-gate.sh: not a mention of a merge word.
PATH_NAME = re.compile(r"[\w.-]*/[\w./-]*|[\w.-]+\.(sh|md|py|json|txt|swift|ya?ml|toml)")
MAX_FILES = 3000  # the most files the REST listing returns

def decide(reason=None):
    if reason:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
            "permissionDecision": "deny", "permissionDecisionReason": "merge gate: " + reason}}))
    sys.exit(0)

def gh(*args, cwd=None):
    out = subprocess.run(["gh", *args], capture_output=True, text=True, cwd=cwd)
    if out.returncode:
        decide("gh failed: " + out.stderr.strip()[:200])
    return json.loads(out.stdout)

def repo_of(directory):
    return gh("repo", "view", "--json", "nameWithOwner", cwd=directory)["nameWithOwner"]

def rest(path, key=None):
    """Every item of a paginated REST list, 100 to a page."""
    pages = gh("api", "--paginate", "--slurp", path + "?per_page=100")
    return [item for page in pages for item in (page[key] if key else page)]

def strip(cmd):
    """Quoting removed, in lower case (macOS file systems ignore case, so GH runs gh)."""
    return re.sub(r"[\"\x27\\]", "", cmd).lower()

def closing(cmd, i):
    """The index just past the parenthesis that closes the one at i, or the end of cmd."""
    depth = 0
    for j in range(i, len(cmd)):
        depth += (cmd[j] == "(") - (cmd[j] == ")")
        if depth == 0:
            return j + 1
    return len(cmd)

def commands(cmd):
    """The simple commands in cmd, each a list of (text, kind) words, with quoting read as the shell
    reads it. kind is "" for a word the shell leaves alone, "x" for one holding an unquoted
    expansion (which can split into several words) and "g" for any other the shell could change: a
    glob, brace or (a|b) group, a quoted expansion or a quote left open. Redirection targets are
    left out."""
    out, words, parts, kind, started, target = [], [], [], "", False, False
    def add(piece, k=""):
        nonlocal kind, started
        parts.append(piece)
        started = True
        kind = "x" if "x" in (kind, k) else kind or k
    def end_word():
        nonlocal parts, kind, started, target
        text = "".join(parts).lower()
        if started and not target:
            words.append((text, "" if text in ("[", "[[", "{") else kind))  # keywords, not globs
        target = target and not started
        parts, kind, started = [], "", False
    def end_command():
        nonlocal words
        end_word()
        if words:
            out.append(words)
        words = []
    i = 0
    while i < len(cmd):
        c, plain = cmd[i], PLAIN.match(cmd, i)
        if c == "#" and not started:
            end = cmd.find("\n", i)
            i = len(cmd) if end < 0 else end  # a comment
        elif plain:
            add(plain.group())
            i = plain.end()
        elif c == "\\":
            add(cmd[i + 1:i + 2])
            i += 2
        elif c in "\x27\"":
            j = cmd.find(c, i + 1)
            body = cmd[i + 1:] if j < 0 else cmd[i + 1:j]
            add(body, "g" if j < 0 or c == "\"" and DOLLAR.search(body) else "")
            i = len(cmd) if j < 0 else j + 1
        elif c == "`":
            j = cmd.find("`", i + 1)
            j = len(cmd) if j < 0 else j + 1
            add(cmd[i:j], "x")
            i = j
        elif c == "$":
            add(c, "x")
            i += 1
        elif c == "(" and started:
            j = closing(cmd, i)
            add(cmd[i:j], "g")
            i = j
        elif c in "?*[{":
            add(c, "g")
            i += 1
        elif c in "<>":
            if "".join(parts).isdigit():
                parts, started = [], False  # the 2 of 2>&1
            end_word()
            target = True
            i += 1 + (cmd[i + 1:i + 2] == "&")
        elif c in ";&|()\n":
            end_command()
            i += 1
        else:
            end_word()
            i += 1
    end_command()
    return out

def command_word(words):
    """The kind of the word a simple command runs, past leaders such as env, assignments and options."""
    for text, kind in words:
        if text not in LEADERS and not text.startswith("-") and not ASSIGNMENT.fullmatch(text):
            return kind
    return ""

def risky(cmd):
    """Why the command is denied, or None."""
    cmd = cmd.replace("\\\n", "")
    flat = strip(cmd)
    named_gh = GH.search(flat)
    if named_gh and MERGE_CAPABLE.search(flat):
        return "gh with merge, enqueue, alias, @file, --input or an expansion"
    parsed = commands(cmd)
    said = [any(MENTION.search(t) and not PATH_NAME.fullmatch(t) for t, _ in words) for words in parsed]
    mentioned = any(said)  # a file name such as merge-gate.sh is not a mention
    if named_gh and any(kind for words in parsed for _, kind in words):
        return "gh next to an unquoted glob, brace or expansion"
    for words, says in zip(parsed, said):
        if not mentioned and not any(kind for _, kind in words):
            continue
        if says and any(k for _, k in words):
            return "a merge word next to an unquoted glob, brace or expansion"
        if sum(k == "x" or bool(k) and not FILE.search(t) for t, k in words) > 1:
            return "two words the shell expands, which together can spell gh and merge"
        if command_word(words) == "x" or "x" in (k for _, k in words) and any(t in WRAPPERS for t, _ in words):
            return "a command word built from an expansion"
        if any(INTERPRETER.fullmatch(os.path.basename(t)) for t, _ in words):
            return "a shell or interpreter next to a merge word or an expansion"
    return None

data = json.load(sys.stdin)
cmd = data["tool_input"]["command"].strip()
m = re.fullmatch(r"gh pr merge (\d+) --squash --match-head-commit ([0-9a-f]{40})", cmd)
if not m:
    reason = risky(cmd)
    if reason:
        decide(reason + " is denied; merge with exactly gh pr merge <number> --squash "
               "--match-head-commit <head sha>, and put other such text in a file (--body-file)")
    decide()
project = os.environ.get("CLAUDE_PROJECT_DIR")
if not project:
    decide("CLAUDE_PROJECT_DIR is not set, so the project repository is unknown")
repo = repo_of(project)
cwd = data.get("cwd")
if cwd and os.path.realpath(cwd) != os.path.realpath(project) and repo_of(cwd) != repo:
    decide(f"the command runs in {repo_of(cwd)}, not in {repo}")
owner, name = repo.split("/")

query = """query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){
  pullRequest(number:$number){state isDraft baseRefName headRefOid
    reviews(last:50){nodes{state author{login} commit{oid}}}
    reviewThreads(first:100){pageInfo{hasNextPage} nodes{isResolved}}}}}"""
pr = gh("api", "graphql", "-f", "query=" + query, "-F", "owner=" + owner, "-F", "repo=" + name,
        "-F", "number=" + m.group(1))["data"]["repository"]["pullRequest"]
if pr["state"] != "OPEN" or pr["isDraft"] or pr["baseRefName"] != "main":
    decide("the pull request is not open, ready and into main")
sha = pr["headRefOid"]
if m.group(2) != sha:
    decide(f"the head is {sha}, not the commit named in --match-head-commit")
# REST, not GraphQL: only REST gives a renamed file its previous path.
files = rest(f"repos/{repo}/pulls/{m.group(1)}/files")
# Lowercase: macOS checks out MISE.toml over mise.toml.
paths = [p.lower() for f in files for p in (f["filename"], f.get("previous_filename")) if p]
touched = [p for p in paths
           if p.startswith(GUARDRAIL_DIRS) or os.path.basename(p) in GUARDRAIL_FILES or MISE.search(p)]
if len(files) >= MAX_FILES or touched:
    which = touched[:5] or f"{MAX_FILES} files or more"
    decide(f"it changes the guardrails or the Gate ({which}): the maintainer merges it")

runs = rest(f"repos/{repo}/commits/{sha}/check-runs", "check_runs")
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
