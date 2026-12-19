# The image of the project's dev container, which .devcontainer/devcontainer.json builds, named by its tag and the
# digest of its multi-architecture index, which Dependabot's docker entry for /.devcontainer moves (the template's
# ADR-0008 and ADR-0062, in docs/decisions/project-template/). .template/Initialize-DevContainer.ps1 installs the rest.
# Ubuntu 26.04, the release whose archive offers the 64tass package that TASS in tools/roms-build.mjs names.
FROM mcr.microsoft.com/devcontainers/base:resolute@sha256:e15941f70f26542ef9b0ef4bb64f88b8ecdfe8c3372e730ab6e405792805e742

# 64tass, the assembler that builds the ROMs (the project's ADR-1001): Ubuntu's package of the version TASS in
# tools/roms-build.mjs pins, which tools/tass-install.mjs installs in CI and the Copilot setup steps, so
# ./build/build.ps1 runs in the container as it is. tools/dev-setup.test.mjs keeps the two versions alike.
RUN apt-get update \
    && export DEBIAN_FRONTEND=noninteractive \
    && apt-get install -y --no-install-recommends 64tass=1.60.3243-1build1 \
    && 64tass --version \
    && rm -rf /var/lib/apt/lists/*
