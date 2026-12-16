# CLAUDE.md

Guidance for Claude Code in this repository. Machine-specific notes go in `CLAUDE.local.md`
(git-ignored).

# loveseattv-server

The self-hosted backend of LoveseatTV, a cozy Apple TV media hub and Home Assistant companion
(the app is `cbyrd01/loveseattv-tvos`). It ingests Apple TV `media_player` events from Home
Assistant's WebSocket API, resolves them against TMDB (and optionally Schedules Direct), keeps a
watch-event ledger (per profile, plus Together mode with `viewers: [...]`, with launch-context
attribution), and serves an OpenAPI-described HTTP API with a pluggable `PlaybackTarget`
(streaming-app deep links now, local media servers such as Jellyfin later). It runs in Docker.

**Status:** the scaffold slice is built: config, logger, SQLite, `/health`, the OpenAPI document,
the build container and the runtime image, and device pairing (bearer tokens, the host's `pair`,
`devices` and `revoke` command). Home Assistant app packaging is built too
(`home-assistant/loveseattv/`, `runtime-ha` image), and a `vX.Y.Z-<pre>` tag publishes both
images as prereleases (`.github/workflows/publish.yml`, `docs/releasing.md`). Profiles and
watch groups come next.

## Commands

- Once per clone: `mise install`, then `mise run setup` (dependencies through sfw, git hooks).
- The gate: `mise run gate`, the checks CI runs: the `gate` image (Biome, Knip, `tsc --noEmit`
  and Vitest, with no network), the `runtime` image, then the host checks. In the sandbox, run
  `docker build --target gate .` and `docker build --target runtime .` as commands of their
  own, then `mise run lint-shell ::: lint-workflows ::: hook-tests ::: secrets`.
- Tests: `scripts/test-in-container.sh [vitest args]`. Vitest and the server run only in
  containers: Vitest as uid 1000 (on Linux, `-u` needs `openapi/` and its files writable by
  that uid), the server as uid 65532. The hooks' Biome, `tsc` and Knip run on the host.
  `pnpm format` fixes formatting.
- Migrations: after changing `src/schema.ts`, run `pnpm exec drizzle-kit generate`, then
  `pnpm format` (drizzle-kit writes `snapshot.json` unformatted and the gate's Biome checks
  `drizzle/`).
- Installing dependencies: `mise run install` only. **Never `npm`, `npx`, `pnpm dlx` or a
  bare `pnpm add`**: every download goes through Socket Firewall Free (`sfw pnpm …`).

## Stack

- Node 26 LTS runs TypeScript directly: erasable syntax only (no `enum`, `namespace`,
  parameter properties or decorators), and relative imports end in `.ts`.
- Hono 4 with `@hono/zod-openapi`, Zod, Drizzle 1.0 RC on `node:sqlite` (not better-sqlite3),
  `home-assistant-js-websocket`, pino. TMDB and Schedules Direct through `fetch`, no SDKs.
- Vitest, with msw for HTTP; tests never reach the network.

## Engineering rules

- **Bring your own key:** never commit, bundle, default or log an API key or token (TMDB,
  Schedules Direct, Home Assistant). They come from the environment or a mounted config file,
  read as `X` or `X_FILE`. No file with values is committed: `compose.yaml` and
  `docs/configuration.md` document the variables.
- **TMDB:** show the TMDB logo and "This product uses the TMDB API but is not endorsed or
  certified by TMDB."; credit watch-provider data to JustWatch; non-commercial use; cache at
  most 6 months.
- **Schedules Direct:** open-source use only, a versioned User-Agent, at most 100 token
  requests a day and one sync an hour.
- Everything from Home Assistant, TMDB, Schedules Direct and API clients is untrusted: parse it
  with Zod at the boundary.
- Strict TypeScript, no `any`, no warnings. Small, single-purpose files of at most 300 lines.
- TDD: watch each test fail before writing the code that passes it.
- Log with pino; never log tokens or whole Home Assistant payloads.
- Comments and docs state the current rule or fact. History belongs in git.

## Passing the gate the first time

The checks run as early as they can, so write to them rather than fixing afterwards:

- **Each edit:** a hook formats and lints the file (Biome; shfmt and ShellCheck; zizmor) and
  returns what's left. Fix it before the next edit. **Each stop:** `tsc` and Biome on changed
  TypeScript. **Each commit:** the staged files' linters, and Knip. **CI:** the same steps as
  `mise run gate`.
- Limits the linters enforce as errors: functions at most 60 lines (tests exempt) and cognitive
  complexity at most 15; files at most 300 lines; no `any`; no `console` (pino); no unused
  files, exports or dependencies (Knip); no Biome warnings.
- Shell: 4-space indent, ShellCheck clean. Temporary files use
  `mktemp -d "${TMPDIR:-/tmp}/name.XXXXXX"`: a bare `mktemp` on macOS ignores `TMPDIR`, which
  the sandbox sets. A `# shellcheck disable=` or `biome-ignore` carries
  its reason on the same line.
- A task is done when the gate passes, with its output shown.

## Documentation and writing

@docs/writing-style.md

- Everything Claude writes follows `docs/writing-style.md` (imported above): docs, comments,
  commit messages, pull request titles and descriptions, issues, review replies and web pages.
- `README.md` says what the project is, what it needs and how to start. `docs/` holds the
  rest, written for the person hosting the server first, then for contributors. Claude decides what to
  document and when.
- Docs change in the same commit as the behaviour, setup, configuration, commands, API or
  architecture they describe.
- **Architecture:** once the server and the app talk to each other, model the system as C4
  diagrams in Structurizr DSL at `docs/architecture/workspace.dsl` (system context and
  containers, components where they help), and update it in the same pull request as any change
  to containers, integrations or how they connect. Structurizr (`structurizr/structurizr`) is
  the maintainer's choice; vet its CLI or Docker image with `/vet-dependency` when the first
  diagram is due. It is mostly one maintainer's project, an accepted exception.

## Dependencies: a hard rule

- **Never add, replace or major-upgrade a third-party dependency without the maintainer's
  explicit approval in the conversation**, after vetting it with `/vet-dependency`. That covers
  npm packages, mise tools, GitHub Actions, container base images, skills, plugins and MCP servers.
- Vetting criteria: maintained (a release in the last 6 months), popular and battle-tested,
  a healthy community (several active maintainers, not one person's project), production-mature,
  and an OSI licence compatible with Apache-2.0. Prefer what the platform already provides.
- **Versions:** the newest release that has cleared the 3-day cooldown, unless there is a good
  reason and the maintainer approves it.

## Guardrails

`.claude/settings.json` asks before dependency commands and edits to `package.json`,
`pnpm-workspace.yaml`, `mise.toml` and workflows, and denies edits to lockfiles, hooks,
`.gitleaks.toml` and its own settings, `--no-verify`, `core.hooksPath` changes, force
pushes, and merging other than through the merge gate. Hooks: `merge-gate.sh` (see Merging),
`format-lint.sh` (after each edit, Biome, shfmt and ShellCheck, or zizmor on the edited file),
`stop-gate.sh` (typecheck and lint when TypeScript changed), `docs-check.sh` (at a stop, a reminder to update the docs when code changed
and they didn't).
These are guardrails against slips; only the maintainer changes them.

- **Sandbox:** shell commands run in Claude Code's sandbox (`sandbox` in `.claude/settings.json`).
  They can write only inside the repository, the temp folder and the pnpm and mise caches, and
  reach only the hosts listed there; a new host asks first. They may listen on localhost ports (`allowLocalBinding`), for test
  servers. `git push`, `fetch` and `pull`,
  `gh`, `hc`, `docker` and `scripts/test-in-container.sh` (which calls docker) run outside it, because they need the Keychain, `.git/config` or a
  local socket.
  Run `mise run setup` yourself: the sandbox blocks the `.git/config` write it makes.

## Workflow

- Each piece of work is built on its own branch and lands on `main` through a pull request.
  `main` is protected: pull requests only, the `Gate` check and CodeQL green, every review
  thread resolved, linear history, no force push or deletion. Claude merges only as in Merging.
- New behaviour: `superpowers:brainstorming`, then `superpowers:writing-plans`, then
  `superpowers:subagent-driven-development` (the `implementer` agent), test-first throughout.
  Specs and plans go in `notes/specs/` and `notes/plans/` (git-ignored, never committed).
- Commit as often as is useful; each commit passes the local gate (the pre-commit hook lints
  the staged files).
- Once per pull request, before opening it: `/simplify`, then `/code-review high`, fixing
  each finding, then the gate and the docs (see Documentation and writing). Don't rerun them
  for commits that answer review findings.
- A milestone ends with `/code-review xhigh` and `/security-review`.
- Bugs: `superpowers:systematic-debugging`. Say something works only with the gate's output
  in hand (`superpowers:verification-before-completion`).

## Reviews converge

Reviews exist to catch real defects, and each round costs the maintainer's CodeRabbit allowance
and time. So:

- **Threat model.** Claude is a cooperative agent. The hooks and settings catch slips, and
  `main`'s ruleset plus the maintainer's auto-mode rules are the enforcement. A finding that
  needs deliberate evasion (quoting tricks, globs, substitutions, aliases, interpreters,
  encoded commands) to get past a hook is out of scope: reply saying so and resolve the thread.
- **Fix what's real, answer the rest.** Fix a finding that is a defect, test-first. Otherwise
  reply in one or two sentences with why it doesn't apply, then resolve that thread. Never
  comment `@coderabbitai approve` or `resolve`.
- **Two rounds.** After two rounds of fixes for CodeRabbit on one pull request, stop. Write the
  open findings and your view on each into a pull request comment, and ask the maintainer.
- **No arms races.** If a fix to one finding produces a new finding of the same kind, the design
  is wrong for the problem: stop and ask the maintainer rather than patching again.

## Merging

- CodeRabbit reviews every pull request (`.coderabbit.yaml`). After each push, check that it
  reviewed the head commit; if it didn't (with fewer than 10 stars a review can need a trigger),
  comment a line holding only `@coderabbitai review`. Reviews share the maintainer's hourly
  allowance: `@coderabbitai rate limit` shows what's left.
- Merge with exactly `gh pr merge <number> --squash --match-head-commit <head sha>`. The
  `merge-gate.sh` hook allows it only when, on that head commit, the Gate succeeded, no check
  failed, CodeRabbit approved that commit and no review thread is open. Never `--admin`,
  `--auto`, an alias or the API.
- **A pull request that changes the guardrails or what the Gate runs** (`.claude/`, `scripts/`,
  `.github/`, `.coderabbit.yaml`, `.gitleaks*`, `mise.*`, `Dockerfile`, `.dockerignore` and the
  tool configs and manifests)
  **is merged by the maintainer**, never by Claude. Pull requests merge only into `main`.

## Models

- The main session runs Opus 5.5 at its default effort.
- Subagents (`.claude/agents/`): `explorer` (Haiku 5.5, read-only search), `implementer`
  (Sonnet 5.5, one well-scoped plan task), `architect` (Fable 5.2, read-only: architecture
  decisions and root causes that survived two fixes).
- Raise effort when work is skipped (files unread, tests not run); move to a larger model when
  the reasoning is wrong despite full context. `max` and `ultra` only when the maintainer asks.
- Context: `/clear` between unrelated tasks; send broad searches to `explorer`.
