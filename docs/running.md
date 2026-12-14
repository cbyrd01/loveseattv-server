# Running the server

The server ships as a container image. You build it from this repository; there is no
published image yet.

## With Docker Compose

```sh
docker compose up -d
```

`compose.yaml` builds the image as `loveseattv-server:local`, publishes port `8080` and keeps
the database in a named volume, `data`, mounted at `/data`. Set `PORT` and `LOG_LEVEL`
in the shell or in a `.env` file next to `compose.yaml` (see [Configuration](configuration.md)).
The root filesystem is read-only; the server writes only to `/data` and to a `tmpfs` at `/tmp`,
which SQLite uses for temporary files.

## With `docker run`

```sh
docker build --target runtime -t loveseattv-server:local .
docker run -d --name loveseattv-server --read-only --tmpfs /tmp \
  -p 8080:8080 -v loveseattv-data:/data \
  --restart unless-stopped loveseattv-server:local
```

If you change `PORT`, pass it with `-e PORT=9090` and publish that port.

## The `/data` volume

The image sets `DATABASE_PATH=/data/loveseattv.db`. The server runs as uid 65532 (`nonroot`),
and `/data` in the image is owned by that user, so a named volume works as is.

A bind mount keeps the host directory's ownership, so make it writable by uid 65532 first:

```sh
mkdir -p ./data && sudo chown 65532:65532 ./data
```

If the server can't open the database it logs the path and exits with status 1.

Keep the database on a local disk. SQLite's WAL mode doesn't work reliably on network
filesystems such as NFS or SMB.

## Stopping

On `SIGTERM` or `SIGINT` the server stops accepting connections and waits up to 8 seconds
for open requests, then drops the rest and closes the database. The 8 second deadline leaves
about 2 seconds of Docker's default 10 second stop timeout. A stop with no open requests took
0.15 seconds; a stop with a stuck connection has been tested inside the server process, not
with `docker stop`.

## Health check

The image checks `GET /health` on `PORT` every 30 seconds. `docker ps` shows `healthy` once
it answers. The response looks like this:

```json
{"status":"ok","name":"loveseattv-server","version":"0.1.0"}
```

`name` is always `loveseattv-server`. `version` is the server's release version, from
`package.json`. The distroless image has no shell, so `docker exec` can't open one.

## Pairing devices

Devices pair with a code you create inside the container. See [Pairing a device](pairing.md).

## Upgrading

Pull the new source, then rebuild and recreate the container:

```sh
git pull
docker compose up -d --build
```

The `data` volume survives; `docker compose down -v` deletes it. The server applies any new
database migrations when it starts, and so does the `pair` command (see
[Pairing a device](pairing.md)), so there is no separate migration step.
