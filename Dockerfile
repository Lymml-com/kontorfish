# syntax=docker/dockerfile:1
# Kontorfish as one image (ADR 0004): s6-overlay runs the migration bundle once, then the .NET API
# (the only exposed port) and the Angular SSR server, which the API reaches over loopback.
# Build: docker buildx build --platform linux/amd64,linux/arm64 [--build-arg KONTORFISH_VERSION=X.Y.Z] -t kontorfish:dev .

ARG DOTNET_VERSION=11.0
ARG NODE_VERSION=24
ARG S6_OVERLAY_VERSION=3.2.3.2

# --- Angular SSR build (platform-independent JavaScript) ---
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-trixie-slim AS web-build
ENV NX_DAEMON=false NX_NO_CLOUD=true NX_SKIP_NX_CACHE=true
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx nx build web --configuration=production

# --- .NET publish and the migration bundle, cross-compiled for the target architecture ---
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:${DOTNET_VERSION} AS api-build
ARG TARGETARCH
# MinVer can't read the tag here (no .git in the context), so the version is passed in (ADR 0009).
ARG KONTORFISH_VERSION=0.0.0-local
# The OpenAPI document is a development artifact (ADR 0007); don't generate it here.
ENV OpenApiGenerateDocumentsOnBuild=false DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 \
    MinVerVersionOverride=${KONTORFISH_VERSION}
WORKDIR /src/backend
COPY backend/global.json backend/dotnet-tools.json backend/Directory.Build.props backend/Directory.Packages.props backend/.editorconfig ./
COPY backend/Kontorfish.ServiceDefaults/Kontorfish.ServiceDefaults.csproj Kontorfish.ServiceDefaults/
COPY backend/Kontorfish.Api/Kontorfish.Api.csproj Kontorfish.Api/
RUN dotnet tool restore && dotnet restore Kontorfish.Api -a $TARGETARCH
COPY backend/Kontorfish.ServiceDefaults/ Kontorfish.ServiceDefaults/
COPY backend/Kontorfish.Api/ Kontorfish.Api/
RUN dotnet publish Kontorfish.Api -c Release -a $TARGETARCH --no-self-contained --no-restore -o /out/api
# `ef migrations bundle` needs a full RID; Docker's amd64 is .NET's x64.
RUN RID=linux-$([ "$TARGETARCH" = "amd64" ] && echo x64 || echo "$TARGETARCH") && \
    dotnet ef migrations bundle -p Kontorfish.Api -s Kontorfish.Api --configuration Release -r "$RID" -o /out/migrate/efbundle --force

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
USER root
COPY --from=s6 /s6root/ /
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=api-build /out/api /app/api
COPY --from=api-build /out/migrate /app/migrate
COPY --from=web-build /src/web/dist/apps/web /app/web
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
EXPOSE ${ASPNETCORE_HTTP_PORTS}
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=2s --retries=3 \
    CMD ["node", "/app/healthcheck.mjs"]
ENTRYPOINT ["/init"]
