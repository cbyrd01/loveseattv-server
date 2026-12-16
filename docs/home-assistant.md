# Running as a Home Assistant app

The repository doubles as a Home Assistant app repository. The app runs the same server as the
standalone image, started by the Supervisor, and reads its settings from the app's
Configuration tab. Its image is `ghcr.io/cbyrd01/loveseattv-server-ha`, for amd64 and aarch64.
The versions are prereleases (`0.1.0-alpha.1` and on), and Home Assistant marks the app
experimental. If the app doesn't appear in the store after you add the repository, turn on
Advanced mode in your user profile: Home Assistant versions that still have that setting may
hide experimental apps without it.

## Adding the repository

In Home Assistant, open **Settings > Apps > App store**, then the menu (three dots) >
**Repositories**, and add `https://github.com/cbyrd01/loveseattv-server`.

## Port

The app publishes `8080/tcp` on host port `8080`. Change the host port under **Network** on the
app's Configuration tab. The server inside the container always listens on `8080`. Enter the
host port and Home Assistant's address in the Apple TV app.

## Options

The app has one option, `log_level`, which sets `LOG_LEVEL` (see
[Configuration](configuration.md#as-a-home-assistant-app)). The default is `info`. The Supervisor
rejects a value outside `fatal`, `error`, `warn`, `info`, `debug`, `trace` and `silent`.

## Data

The Supervisor mounts the app's data folder at `/data`, and the database is
`/data/loveseattv.db`. It is included in Home Assistant backups of the app; Home Assistant stops
the app while it takes one (`backup: cold`), so SQLite's files are copied at one moment.

## Running as root, then 65532

The app image is the standalone `runtime` image with `USER 0` added (the `runtime-ha` build
target). The Supervisor mounts `/data` owned by root, so a server running as uid 65532 can't
write to it. At start the server reads `/data/options.json`, hands `/data` and any existing
database files to uid and gid 65532, drops its groups and switches to 65532 before it opens the
database. The server process never runs as root after that point. The container healthcheck and
`docker exec` commands start as root in this image.

## Pairing a device

Pairing needs a command run inside the container, and the Terminal & SSH app can't run commands
in another app's container. A pairing page in the Home Assistant sidebar is planned. Until it
ships, a device can't be paired from Home Assistant.

## Building the image

```sh
docker build --target runtime-ha -t loveseattv-server-ha:local .
```
