# syntax=docker/dockerfile:1
# Kontorfish as one image (ADR 0004): s6-overlay runs the migration bundle once, then the .NET API
# (the only exposed port), the Angular SSR server, which the API reaches over loopback, and the .NET worker.
# It contains no build steps: the app comes from artifacts/, written by build/artifacts.sh (ADR 0009).
# Build: build/artifacts.sh && docker buildx build --platform linux/amd64,linux/arm64 -t kontorfish:dev .

ARG DOTNET_VERSION=11.0
ARG NODE_VERSION=24
ARG S6_OVERLAY_VERSION=3.2.3.2

# --- s6-overlay, unpacked for the target architecture ---
FROM --platform=$BUILDPLATFORM debian:trixie-slim AS s6
ARG S6_OVERLAY_VERSION TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /tmp/s6
RUN S6_ARCH=$([ "$TARGETARCH" = "arm64" ] && echo aarch64 || echo x86_64) && \
    url=https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION} && \
    for f in s6-overlay-noarch.tar.xz "s6-overlay-${S6_ARCH}.tar.xz"; do \
      curl -fsSLO "$url/$f" && curl -fsSLO "$url/$f.sha256" && sha256sum -c "$f.sha256" || exit 1; \
    done && \
    mkdir /s6root && for f in *.tar.xz; do tar -C /s6root -Jxpf "$f"; done

# --- Node runtime for the target architecture ---
FROM node:${NODE_VERSION}-trixie-slim AS node

# --- Runtime: ASP.NET (not chiseled: s6 needs a shell), Node and s6-overlay ---
FROM mcr.microsoft.com/dotnet/aspnet:${DOTNET_VERSION}
ARG TARGETARCH
USER root
COPY --from=s6 /s6root/ /
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY artifacts/linux-${TARGETARCH}/api/ /app/api/
COPY artifacts/linux-${TARGETARCH}/worker/ /app/worker/
COPY artifacts/linux-${TARGETARCH}/migrate/ /app/migrate/
COPY artifacts/web/ /app/web/
COPY docker/healthcheck.mjs /app/healthcheck.mjs
COPY docker/rootfs/ /

# The database connection comes from ConnectionStrings__kontorfish, set when running the container.
# The ports are defined here only; the s6 services and the health check read these variables.
ENV ASPNETCORE_HTTP_PORTS=8080 \
    SSR_PORT=4000 \
    S6_BEHAVIOUR_IF_STAGE2_FAILS=2 \
    S6_CMD_WAIT_FOR_SERVICES_MAXTIME=0 \
    S6_SERVICES_GRACETIME=6000 \
    S6_KILL_GRACETIME=2000
ENV Kontorfish__SsrUrl=http://127.0.0.1:${SSR_PORT}
# The worker writes this file after every check, and the health check looks at its age.
ENV Kontorfish__WorkerHeartbeatFile=/tmp/kontorfish-worker-heartbeat
EXPOSE ${ASPNETCORE_HTTP_PORTS}
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=2s --retries=3 \
    CMD ["node", "/app/healthcheck.mjs"]
ENTRYPOINT ["/init"]
