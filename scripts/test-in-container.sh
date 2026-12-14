#!/usr/bin/env bash
# Runs Vitest in the `deps` image: the working tree is mounted read-only, the network is off,
# and node_modules comes from the image, never from the host.
# `-u` (update snapshots) also mounts openapi/ writable. The container runs as uid 1000, so on a
# Linux host where you are another uid, openapi/ and its files must be writable by uid 1000
# for `-u`.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

docker build --quiet --target deps --tag loveseattv-server:deps . >/dev/null

mounts=(-v "$PWD":/work:ro -v /work/node_modules)
for arg in "$@"; do
    if [[ $arg == "-u" || $arg == "--update" ]]; then
        mkdir -p openapi
        mounts+=(-v "$PWD/openapi":/work/openapi)
        break
    fi
done

docker run --rm --network none "${mounts[@]}" loveseattv-server:deps pnpm exec vitest run "$@"
