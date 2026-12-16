# Running the server

The server ships as a container image. Prerelease images are published as
`ghcr.io/cbyrd01/loveseattv-server:<version>`, for amd64 and arm64, with versions such as
`0.1.0-alpha.1` and no `latest` tag. Or build the image from this repository, as Compose does
below.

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

## Permissions

The image runs as uid 65532, and `/data` in the image is owned by 65532:0 with mode 0775. A
named volume takes that ownership on first use. For a host folder, either `chown` it to
65532 (as above) or run the container as the folder's owner:

```sh
docker run --user "$(id -u):$(id -g)" -v "$PWD/data:/data" ...
```

Any uid works if its group is 0 (`--user 1000:0`) and the folder is group-writable (0775),
which covers platforms that assign an arbitrary uid. On a host bind mount that means the
folder needs group 0 (`chgrp 0`) as well as group-write, not only mode 0775. A database that
is already there (`loveseattv.db`, with `loveseattv.db-wal` and `loveseattv.db-shm`) must be
writable by that user too: the folder check passes without it, and the server then fails when
it opens the database. When the user can't write `/data`, the server logs this and exits with
status 1:

```
the data folder /data is not writable by uid 1000 gid 1000: make it owned by that user, or run the container with --user set to the folder's owner
```

Any container started as root (the Home Assistant app image, `--user 0`, or `docker exec -u 0`)
chowns the data folder to 65532:65532 and drops to 65532. That moves the group off 0 and takes
over a bind mount owned by another uid. The Home Assistant app image always starts this way.
Started as root, the server refuses a data folder reached through a symlink (a
`DATABASE_PATH` of `/data/link/loveseattv.db` where `/data/link` is a link) and exits with
status 1 before changing any owner. Point `DATABASE_PATH` at the file in the real folder
instead: `/data/actual/loveseattv.db` when `/data/link` leads to `/data/actual`. The check
covers symlinks only: if the database file is a hard link to a file elsewhere, changing its
owner changes that file's owner too.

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
