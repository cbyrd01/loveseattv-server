# Build container. `docker build --target gate .` runs the checks; the stages `toolchain`,
# `fetch`, `deps` and `prod-deps` feed the test loop and the runtime image.

# One Node version for the build and runtime stages; each fails the build when its node differs.
# The digests decide what node is, so a digest bump changes NODE_VERSION with it.
ARG NODE_VERSION=26.15.0

FROM node:${NODE_VERSION}-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS base
ARG NODE_VERSION
RUN if [ "$(node --version)" != "v${NODE_VERSION}" ]; then \
        echo "build node $(node --version), expected v${NODE_VERSION}" >&2; exit 1; \
    fi

# Node's image supplies node; mise supplies the two other tools (pnpm and sfw), from mise.lock.
FROM base AS toolchain
ARG TARGETARCH
ARG MISE_VERSION=v2026.12.6
ARG MISE_SHA256_AMD64=073b574ef96a105ce36b0a7cfd714f5f2030b4da6639a5189e08cf95d32377a8
ARG MISE_SHA256_ARM64=b9feb492d97f0005cb26c6f3be4a7f217cd14937be6d3eae1214254e1cf2a8b6
ENV MISE_DATA_DIR=/opt/mise \
    MISE_YES=1 \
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

# The npm packages download here, through sfw (apt and the mise tarball above do not). The store
# stays in this layer, so the offline installs below read exactly what this stage fetched.
# From here on the stages run as the image's `node` user (uid 1000), so the tests see non-root
# file permissions. MISE_TRUSTED_CONFIG_PATHS: mise's trust above was root's.
FROM toolchain AS fetch
ENV MISE_TRUSTED_CONFIG_PATHS=/work
RUN chown node:node /work
USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN sfw pnpm fetch

FROM fetch AS deps
RUN --network=none pnpm install --offline --frozen-lockfile

# `pnpm fetch` puts every locked package, dev tools included, in node_modules/.pnpm, and
# `install --prod` only leaves them unlinked. Starting from an empty node_modules keeps the
# runtime image to production dependencies, which is all it may redistribute.
FROM fetch AS prod-deps
RUN --network=none rm -rf node_modules && pnpm install --offline --frozen-lockfile --prod

# The container gate: lint, dead code, types and tests, with no network. CI=true makes Vitest
# fail on a missing snapshot instead of writing it. There is no .git, so Biome runs without VCS.
FROM deps AS gate
# .dockerignore allows only the sources, so this copies tsconfig.json, vitest.config.ts,
# biome.json and whichever of src/, test/ and openapi/ exist.
COPY --chown=node:node . .
RUN --network=none export CI=true \
    && pnpm exec biome ci --error-on-warnings --vcs-enabled=false . \
    && pnpm run knip \
    && pnpm run typecheck \
    && pnpm run test

# Creates /data for the runtime stage: distroless has no shell to do it there.
FROM base AS data-dir
RUN mkdir /data

# What the person hosting runs: distroless Node, no shell, uid 65532, production dependencies
# only. Its entrypoint is /nodejs/bin/node.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:98f3e55809fbef854a14bbcfc7a83e70906ff818643b60ff1c997a1c9ff49ac9 AS runtime
ARG NODE_VERSION
ENV EXPECTED_NODE_VERSION=${NODE_VERSION}
# Fails the build when the runtime's Node differs from the build stage's.
RUN ["/nodejs/bin/node", "-e", "const want = `v${process.env.EXPECTED_NODE_VERSION}`; if (process.version !== want) { process.stderr.write(`runtime node ${process.version}, build node ${want}\\n`); process.exit(1); }"]
# Exec-form RUN can't expand the ARG, so the check reads it from the environment; empty it after.
ENV EXPECTED_NODE_VERSION=
WORKDIR /app
COPY --from=prod-deps /work/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY drizzle ./drizzle
COPY LICENSE THIRD-PARTY-NOTICES.md ./
LABEL org.opencontainers.image.title="LoveseatTV Server" \
      org.opencontainers.image.source="https://github.com/cbyrd01/loveseattv-server" \
      org.opencontainers.image.licenses="Apache-2.0"
COPY --from=data-dir --chown=65532:0 --chmod=0775 /data /data
ENV DATABASE_PATH=/data/loveseattv.db
VOLUME /data
EXPOSE 8080
USER 65532
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["/nodejs/bin/node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 8080}/health`, { signal: AbortSignal.timeout(4000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["src/main.ts"]

# The Home Assistant app image: the standalone image, started as root so the server can take
# over the root-owned /data the Supervisor mounts; it drops to 65532 before opening the database.
FROM runtime AS runtime-ha
USER 0

# The last stage is what a plain `docker build .` produces: the standalone image.
FROM runtime
