# Pairing a device

An Apple TV pairs with the server once and keeps a bearer token. You start the pairing from the
host with a command that runs inside the container; the app sends the code it shows to
`POST /api/v1/pairing` and gets the token back. The server stores only a hash of the token.

## Pair a device

With Compose, from the directory holding `compose.yaml`:

```sh
docker compose exec loveseattv-server /nodejs/bin/node src/cli.ts pair
```

If you started the container with `docker run --name loveseattv-server` (see
[running.md](running.md)), use `docker exec -it loveseattv-server` in place of
`docker compose exec loveseattv-server`. `compose.yaml` sets no `container_name`, so under
Compose the container is called `<project>-loveseattv-server-1` and the `docker exec` form needs
that name.

The command prints a code like this:

```text
Pairing code: 123 456 (expires 14:25 UTC, single use)
```

Enter the six digits in the app. The space only makes the code easier to read; the app takes
the six digits.

- A code works for 10 minutes and once.
- Five wrong guesses close the code. Run `pair` again for a new one.
- A new code replaces the old one. Only the latest code can be redeemed, and it never repeats
  the code it replaced.

The command opens the same database as the server (`DATABASE_PATH`, `/data/loveseattv.db` in the
image), so run it in the container that has the `/data` volume.

## List and revoke devices

```sh
docker compose exec loveseattv-server /nodejs/bin/node src/cli.ts devices
docker compose exec loveseattv-server /nodejs/bin/node src/cli.ts revoke <deviceId>
```

`devices` prints one line per device: the id, the name the app gave and the time it paired,
oldest first. `revoke` deletes the device and prints `Revoked <deviceId>`; its token stops
working at once. An unknown id exits with status 1. The device can also revoke itself with
`DELETE /api/v1/devices/current`.

Wrong usage prints the usage line and exits with status 2.

## Use HTTPS

The token travels in an `Authorization` header on every request. Over plain HTTP anyone on the
network path can read it. Put the server behind HTTPS before you pair a device outside a network
you control: Tailscale Serve, or a reverse proxy with a certificate.

A proxy doesn't close the server's own HTTP port. When the proxy runs on the same host, publish
the port on the loopback address only, so devices can't reach the server around it. In
`compose.yaml`:

```yaml
    ports:
      - "127.0.0.1:${PORT:-8080}:${PORT:-8080}"
```

Then run `docker compose up -d`: a running container keeps its old port mapping until Compose
recreates it.

With `docker run`, a container's port mapping can't be changed. Remove the container with
`docker rm -f loveseattv-server`, then start it again with the command you first used (see
[Running the server](running.md)), changing only the port option: `-p 8080:8080` becomes
`-p 127.0.0.1:8080:8080`, or your own `PORT` in both places. Keep the same `/data` mount, so the
server finds the same database and the paired devices. Before you remove the container, this
shows what is mounted at `/data`, including an anonymous volume if the first command had no
`-v` for it:

```sh
docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Type}} {{if .Name}}{{.Name}}{{else}}{{.Source}}{{end}}{{end}}{{end}}' loveseattv-server
```

Mount that volume or directory at `/data` in the new command.

If a device's token may have crossed a network in clear, revoke the device and pair it again.

The endpoints and their rules are in [The HTTP API](api.md), and the error responses in
[API problems](api-problems.md).
