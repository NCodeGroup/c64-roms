#!/usr/bin/env pwsh
# Copyright © NCode Group
# SPDX-License-Identifier: MIT

<#
.SYNOPSIS
Builds the four ROMs into artifacts/roms/ and the files a release attaches into artifacts/release/.

.DESCRIPTION
tools/roms-build.mjs builds kernal.rom, basic.rom, chargen.rom and dos1541.rom from roms/ into artifacts/roms/:
64tass assembles BASIC and the KERNAL as one program and the 1541's DOS, and the character set is built from
roms/chargen/glyphs.txt. Then tools/roms-release.mjs copies the four ROMs, roms/NOTICE.md and LICENSE.txt into
artifacts/release/ and writes SHA256SUMS there, the SHA-256 of each in the format sha256sum reads (ADR-1001).

64tass must be the version TASS in tools/roms-build.mjs pins. It is found at the path in the TASS64 environment
variable, else in the cache folder where node tools/tass-install.mjs --install put it, else on PATH; that command
installs it when it is missing, as CONTRIBUTING.md says. Node.js is found on PATH, or through .template/Use-Node.ps1.

.EXAMPLE
./build/build.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$root = Split-Path -Parent $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    . (Join-Path $root '.template/Use-Node.ps1')
}

node (Join-Path $root 'tools/roms-build.mjs')
node (Join-Path $root 'tools/roms-release.mjs')
