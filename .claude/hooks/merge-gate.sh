#!/bin/sh
# PreToolUse (Bash): Claude merges a pull request only once it has been reviewed (CLAUDE.md,
# Merging). The ruleset on main is the real enforcement (the required checks and CodeRabbit's
# approval of the latest push, no bypass); this hook is a second layer against slips, not a
# sandbox: a determined program can always reach GitHub some other way.
#
# One rule, read on the command with line continuations, quotes and backslashes removed, in
# lower case and with brace words expanded: a command that names gh (or holds a glob word that
# can expand to it) together with merge, enqueue, alias (or a glob word for one), @file, --input
# or an expansion is denied, as is an expansion next to the word merge. Every Bash command starts
# Python for this (about 20 ms). Put text that must say such things in a file (--body-file).
# The one exception is exactly `gh pr merge <number> --squash --match-head-commit <sha>`, allowed when,
# for that pull request into main: the head is that sha, the Gate succeeded, CodeRabbit's check
# completed, no other check failed, CodeRabbit approved that commit, no review thread is open, and
# no guardrail or Gate-defining file changed or was renamed away (those wait for the maintainer),
# and the command runs in this project's repository. Anything that goes wrong denies.
# shellcheck disable=SC2016
python3 -I -c '
import fnmatch, itertools, json, os, re, subprocess, sys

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
MERGE_CAPABLE = re.compile(r"merge|enqueue|\balias\b|=@|--input|[$`]")
MERGE_WORDS = ("merge", "enqueue", "alias")
GLOB = re.compile(r"[?*[]")
BRACE_LIMIT = 64  # alternatives kept per brace word
BRACE = re.compile(r"\{([^{}]*,[^{}]*)\}|\{(-?\d+|[a-z])\.\.(-?\d+|[a-z])(?:\.\.(-?\d+))?\}")
# Words that come before the command word of a simple command.
LEADERS = {"!", "{", "do", "then", "else", "elif", "if", "while", "until", "time", "env", "command",
           "exec", "nohup", "nice", "sudo", "xargs"}
EXPANSION = re.compile(r"[$`]|\beval\b")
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

def sequence(first, last, step):
    """The values of a brace sequence such as {1..3} or {a..e..2}, or None when the shell leaves it."""
    step = abs(int(step or 1)) or 1
    if re.fullmatch(r"-?\d+", first) and re.fullmatch(r"-?\d+", last):
        lo, hi, show = int(first), int(last), str
    elif first.isalpha() and last.isalpha():
        lo, hi, show = ord(first), ord(last), chr
    else:
        return None
    values = range(lo, hi + 1, step) if lo <= hi else range(lo, hi - 1, -step)
    return (show(v) for v in values)

def braces(word):
    """The words a brace expression expands to: me{r,}ge to merge and mege, m{e..e}rge to merge."""
    m = BRACE.search(word)
    alts = m and (m.group(1).split(",") if m.group(1) is not None
                  else sequence(m.group(2), m.group(3), m.group(4)))
    if not alts:
        yield word
        return
    for alt in alts:
        yield from braces(word[:m.start()] + alt + word[m.end():])

def strip(cmd):
    """Continuations, then quoting removed, in lower case (macOS file systems ignore case, so GH
    runs gh)."""
    return re.sub(r"[\"\x27\\]", "", cmd.replace("\\\n", "")).lower()

def normalise(flat):
    """Each brace word replaced by its expansions."""
    return " ".join(w for word in flat.split() for w in itertools.islice(braces(word), BRACE_LIMIT))

def runs_expansion(flat):
    """Whether the command word of a simple command comes from an expansion, as in ${a}h, which
    could spell gh."""
    for segment in re.split(r"[;|&()\n]+", flat):
        for word in segment.split():
            if word in LEADERS or word.startswith("-") or re.fullmatch(r"[a-z_][a-z0-9_]*=.*", word):
                continue
            if EXPANSION.search(word):
                return True
            break
    return False

def spells(flat, names):
    """The names that a glob word could expand to. The last path part counts (/usr/bin/g? is
    gh) and needs a letter, so a bare * or ?? does not count."""
    found = set()
    for word in re.split(r"[\s;|&()<>]+", flat):
        part = os.path.basename(word)
        if GLOB.search(part) and re.search(r"[a-z]", part):
            found.update(n for n in names if fnmatch.fnmatchcase(n, part))
    return found

def risky(cmd):
    stripped = strip(cmd)
    flat = normalise(stripped)
    globbed = spells(flat, ("gh", *MERGE_WORDS))
    merge_word = re.search(r"\bmerge\b", flat) or globbed & set(MERGE_WORDS)
    is_gh = GH.search(flat) or "gh" in globbed or runs_expansion(stripped)
    return bool(is_gh and (MERGE_CAPABLE.search(flat) or merge_word)
                or EXPANSION.search(flat) and merge_word)

data = json.load(sys.stdin)
cmd = data["tool_input"]["command"].strip()
m = re.fullmatch(r"gh pr merge (\d+) --squash --match-head-commit ([0-9a-f]{40})", cmd)
if not m:
    if risky(cmd):
        decide("gh with merge, alias, @file, --input or an expansion is denied; merge with exactly "
               "gh pr merge <number> --squash --match-head-commit <head sha>, and put other such "
               "text in a file (--body-file)")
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
