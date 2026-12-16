# Third-party notices

The LoveseatTV Server images (`loveseattv-server` and `loveseattv-server-ha`) contain LoveseatTV
Server itself, licensed under Apache-2.0 (`/app/LICENSE`), and the third-party software below.
This file is at `/app/THIRD-PARTY-NOTICES.md` in each image.

## npm packages

The production dependencies in `/app/node_modules` are under MIT, ISC or Apache-2.0. Each
package's own licence file sits in its folder, except the two below, whose texts follow.
`test/licenses.test.ts` fails the gate when a production dependency has another licence or ships
no licence text that this file doesn't carry.

### `drizzle-orm`

Copyright Drizzle Team. Licensed under the Apache License, Version 2.0, the same text as
`/app/LICENSE` (also at <https://www.apache.org/licenses/LICENSE-2.0>). The project publishes no
NOTICE file. Source: <https://github.com/drizzle-team/drizzle-orm>.

### `@hono/zod-validator`

Source: <https://github.com/honojs/middleware/tree/main/packages/zod-validator>.

```text
MIT License

Copyright (c) 2022 - present, Yusuke Wada and Hono contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Node.js

The images run Node.js from Google's distroless `nodejs26-debian13` base image. Its licence,
including the licences of the libraries bundled into it, is at `/nodejs/LICENSE`. Source:
<https://github.com/nodejs/node>.

## Debian packages

The base image carries a small set of Debian 13 packages (among them `libc6`, `libssl3t64`,
`libstdc++6`, `libgcc-s1`, `zlib1g`, `ca-certificates` and `tzdata`). Each package's copyright
and licence terms are at `/usr/share/doc/<package>/copyright`, and the installed versions are
listed in `/var/lib/dpkg/status.d/`. Some are under the GPL or LGPL. Their complete
corresponding source, for those exact versions, is in Debian's archive at
<https://snapshot.debian.org/> and <https://sources.debian.org/>. The base image is pinned by
digest in the `Dockerfile`, so each image's package versions are fixed.
