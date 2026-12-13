---
name: vet-dependency
description: Vet a proposed third-party dependency (npm package, mise tool, GitHub Action or container image) against the project's Dependency Vetting Criteria and produce the approval table. Use before adding, replacing or major-upgrading any dependency, tool or GitHub Action. Never installs anything.
argument-hint: <package-or-owner/repo> [purpose]
allowed-tools: Bash(gh api *) Bash(pnpm view *) WebFetch
---

# Vet a dependency

Vet `$ARGUMENTS`. This skill only gathers evidence; adding the dependency needs the
maintainer's explicit approval afterwards, in the conversation.

1. Find its source repository (for npm: `pnpm view <pkg> repository.url`).
2. Collect, for `OWNER/REPO`:
   - `gh api repos/OWNER/REPO --jq '{stars:.stargazers_count,pushed:.pushed_at,license:.license.spdx_id,archived,issues:.open_issues_count}'`
   - `gh api repos/OWNER/REPO/releases/latest --jq '.tag_name+" "+.published_at'` (or the
     newest tag when it has no releases)
   - contributors: `gh api -i "repos/OWNER/REPO/contributors?per_page=1&anon=1"`, read the
     `page=N>; rel="last"` number
   - commit spread: `gh api "repos/OWNER/REPO/stats/contributors"`: how much of the last
     year's commits come from the top author
   - a `NOASSERTION` licence: read the LICENSE file itself.
3. Judge each criterion, pass / concern / fail, with the evidence:
   - **Maintained:** a release in the last 6 months, recent commits, not archived.
   - **Popular and battle-tested:** stars, downloads or dependents, known production users.
   - **Healthy community:** several active maintainers (not one person's project), issues
     and PRs answered.
   - **Mature:** stable major version, a changelog, security policy.
   - **Licence:** OSI-approved and compatible with Apache-2.0.
   - **Necessary:** what the platform or an existing dependency already provides instead.
4. Reply with one table row (Package, Purpose, GitHub stars, Last release, Maintainer/community
   health, License), the verdict, and the alternatives you weighed. Then stop and ask.
