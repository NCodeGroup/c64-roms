# The image of the project's dev container, which .devcontainer/devcontainer.json builds, named by its tag and the
# digest of its multi-architecture index, which Dependabot's docker entry for /.devcontainer moves (the template's
# ADR-0008 and ADR-0062, in docs/decisions/project-template/). .template/Initialize-DevContainer.ps1 installs the rest.
# Ubuntu 24.04, as the Copilot cloud agent's ubuntu-latest runner is.
FROM mcr.microsoft.com/devcontainers/base:noble@sha256:88171bb581e19bbb45db77a16a3a5475e2f9ddce025b044c2e5a69a6a1e24fa1

# 64tass, the assembler that builds the ROMs (the project's ADR-1001), from Ubuntu's archive, as CI's build-and-test
# job and .github/workflows/copilot-setup-steps.yml install it, so ./build/build.ps1 runs in the container as it is.
RUN apt-get update \
    && export DEBIAN_FRONTEND=noninteractive \
    && apt-get install -y --no-install-recommends 64tass \
    && 64tass --version \
    && rm -rf /var/lib/apt/lists/*
