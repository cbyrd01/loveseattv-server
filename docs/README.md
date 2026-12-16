# Documentation

Guides for running and using loveseattv-server, written for the person hosting it. The
[README](../README.md) covers what it is and how to start; the pages here go further as the
server grows: installation, configuration, the API and the architecture.

- [Writing style](writing-style.md): how everything here, and everything Claude writes for the
  project, is written.
- [Running the server](running.md): Compose, `docker run`, the data volume, health and upgrades.
- [Home Assistant app](home-assistant.md): repository, port, options, why it starts as root.
- [Configuration](configuration.md): the environment variables the server reads.
- [Pairing a device](pairing.md): pair an Apple TV, list and revoke devices.
- [The HTTP API](api.md): authentication, the endpoints, device names and limits.
- [API problems](api-problems.md): the error types the API returns.
- [Releasing](releasing.md): publishing a prerelease of both images, for the maintainer.
