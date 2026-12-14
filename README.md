# loveseattv-server

The self-hosted server behind [LoveseatTV](https://github.com/cbyrd01/loveseattv-tvos), a cozy
Apple TV media hub and Home Assistant companion. It follows what's playing on your Apple TVs
through Home Assistant, matches it against TMDB, and keeps a shared watch history: one per
person, plus a Together mode for what you watch as a couple.

**Status:** early. The tooling is in place; the server itself is being built.

## Bring your own keys

LoveseatTV ships no API keys. To run it you supply your own:

- a [TMDB](https://www.themoviedb.org/settings/api) API key;
- a Home Assistant long-lived access token;
- optionally, a [Schedules Direct](https://www.schedulesdirect.org) account for live TV
  listings.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming
availability data is provided by JustWatch.

## Running it

`docker compose up -d` builds and starts the server on port 8080. See
[docs/running.md](docs/running.md) for the volume, the health check and upgrading, and
[docs/pairing.md](docs/pairing.md) to pair an Apple TV. To run it as a Home Assistant app, see
[docs/home-assistant.md](docs/home-assistant.md).

## Documentation

See [docs/](docs/README.md).

## Development

`mise install && mise run setup`, then `mise run gate`: it builds the gate and runtime images in
Docker and runs the shell, workflow, hook and secret checks on the host, as CI does. See
[CLAUDE.md](CLAUDE.md) for the rules, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

[Apache-2.0](LICENSE). The images also ship third-party software under its own licences; see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
