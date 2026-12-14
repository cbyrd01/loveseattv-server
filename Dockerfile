# syntax=docker/dockerfile:1
# Build container. `docker build --target gate .` runs the checks; the stages `toolchain`,
# `fetch`, `deps` and `prod-deps` feed the test loop and the runtime image.

# Node's image supplies node; mise supplies the two other tools (pnpm and sfw), from mise.lock.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS toolchain
ARG TARGETARCH
ARG MISE_VERSION=v2026.12.6
ARG MISE_SHA256_AMD64=073b574ef96a105ce36b0a7cfd714f5f2030b4da6639a5189e08cf95d32377a8
ARG MISE_SHA256_ARM64=b9feb492d97f0005cb26c6f3be4a7f217cd14937be6d3eae1214254e1cf2a8b6
ENV MISE_DATA_DIR=/opt/mise \
    MISE_YES=1 \
    PNPM_STORE_DIR=/pnpm-store \
    PATH=/opt/mise/shims:/usr/local/mise/bin:$PATH
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN case "$TARGETARCH" in \
        amd64) arch=x64; sha="$MISE_SHA256_AMD64" ;; \
        arm64) arch=arm64; sha="$MISE_SHA256_ARM64" ;; \
        *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
    && curl -fsSL -o /tmp/mise.tar.gz \
        "https://github.com/jdx/mise/releases/download/${MISE_VERSION}/mise-${MISE_VERSION}-linux-${arch}.tar.gz" \
    && echo "${sha}  /tmp/mise.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/mise.tar.gz -C /usr/local \
    && rm /tmp/mise.tar.gz
WORKDIR /work
COPY mise.toml mise.lock ./
# An optional GitHub token (a build secret, never an ARG or ENV) lifts the API rate limit.
RUN --mount=type=secret,id=github_token,env=MISE_GITHUB_TOKEN \
    mise trust mise.toml \
    && mise install pnpm github:SocketDev/sfw-free \
    && mise reshim

# Every package download goes through sfw. Later stages read only the cache this one fills.
FROM toolchain AS fetch
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm-store \
    sfw pnpm fetch

FROM fetch AS deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm-store \
    pnpm install --offline --frozen-lockfile

FROM fetch AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm-store \
    pnpm install --offline --frozen-lockfile --prod

# The container gate: lint, dead code, types and tests, with no network. CI=true makes Vitest
# fail on a missing snapshot instead of writing it. There is no .git, so Biome runs without VCS.
FROM deps AS gate
# .dockerignore allows only the sources, so this copies tsconfig.json, vitest.config.ts,
# biome.json and whichever of src/, test/ and openapi/ exist.
COPY . .
RUN --network=none export CI=true \
    && pnpm exec biome ci --error-on-warnings --vcs-enabled=false . \
    && pnpm run knip \
    && pnpm run typecheck \
    && pnpm run test
