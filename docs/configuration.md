# Configuration

The server reads its settings from environment variables. If one is set to something invalid,
the server names the variable and what it expects, then exits. It does not print the rejected value.

| Variable | Default | What it does | Valid values |
|---|---|---|---|
| `PORT` | `8080` | The port the HTTP API listens on. | An integer from 1 to 65535. |
| `HOST` | `0.0.0.0` | The address the HTTP API binds to. Set it only when running outside a container: the image needs the default, or the health check (which calls `127.0.0.1`) fails. | Any non-empty host name or address. |
| `LOG_LEVEL` | `info` | How much the server logs. | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `DATABASE_PATH` | `./data/loveseattv.db` | Where the SQLite database lives. The container image sets `/data/loveseattv.db`. | A non-empty file path, or `:memory:` for tests. |

## Secrets

The server reads secrets that later releases add (API keys and tokens) from the variable `X`,
or from the file whose path is in `X_FILE`. The file form suits Docker secrets, which mount at
`/run/secrets/<name>`.

## As a Home Assistant app

When `SUPERVISOR_TOKEN` is set and non-empty, the server runs in app mode and reads
`/data/options.json`. The one option is `log_level`, which sets `LOG_LEVEL`, with the same
values as the table above. An environment variable wins over the option. The database path
(`/data/loveseattv.db`) and the port (`8080`) are fixed in the app.
