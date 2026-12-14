# LoveseatTV

LoveseatTV is the server behind the LoveseatTV Apple TV app. Today it runs, answers
`/health` and pairs Apple TV devices. Following Apple TV playback through Home Assistant and
keeping a watch history for each person and for Together mode are planned.

## Connect the Apple TV app

The app listens on port `8080`. Under **Network** on the app's Configuration tab, you can
change the host port it publishes. Enter that port and your Home Assistant host's address in
the Apple TV app.

## Options

- `log_level`: how much the server logs. One of `fatal`, `error`, `warn`, `info`, `debug`,
  `trace` or `silent`. The default is `info`.

## Current limits

- The image isn't published yet, so the app can't be installed from the store.
- Pairing a device from inside Home Assistant arrives with the sidebar page in a later
  release. The Terminal & SSH app can't run commands in another app's container, so for now
  there is no way to create a pairing code from Home Assistant.
