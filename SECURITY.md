# Security

## Reporting a vulnerability

Please report it privately through GitHub's
[private vulnerability reporting](https://github.com/cbyrd01/loveseattv-server/security/advisories/new)
(the repository's **Security** tab ▸ **Report a vulnerability**). Don't open a public issue.

LoveseatTV is maintained by one person in their own time: expect an answer within a week. Only
the latest commit on `main` is supported.

## Keys and tokens

LoveseatTV is bring-your-own-key. No API key, token or credential is ever committed, bundled
or shipped: TMDB, Schedules Direct and Home Assistant credentials are supplied by whoever runs
it. If you find one in this repository or its history, report it as above.

## What the server trusts

- **Everything it receives is untrusted:** Home Assistant events, TMDB and Schedules Direct
  responses, and API requests are validated (Zod) at the boundary before use.
- **Secrets** come only from the environment or a mounted config file, are never logged, and
  are never returned by the API.
- **Dependencies** are installed through Socket Firewall Free (`sfw`), from a frozen
  lockfile, with pnpm's 3-day release-age delay, build scripts off unless allowed by name,
  and a no-downgrade trust policy.
