#!/usr/bin/env pwsh
# Copyright © NCode Group
# SPDX-License-Identifier: MIT

<#
.SYNOPSIS
Tests the build tools, the test machine and the ROMs ./build/build.ps1 built.

.DESCRIPTION
Runs Node's test runner over tools/*.test.mjs: the tools that build the ROMs, the test machine in tools/c64sim/, the
vendored files' pins, and the ROMs in artifacts/roms/, which run on the test machine. Run ./build/build.ps1 first.

.EXAMPLE
./build/test.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$root = Split-Path -Parent $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    . (Join-Path $root '.template/Use-Node.ps1')
}

$tests = @(Get-ChildItem -Path (Join-Path $root 'tools') -Filter '*.test.mjs' -File)
if ($tests.Count -eq 0) {
    throw 'tools/ has no *.test.mjs file.'
}

Push-Location $root
try {
    node --test @($tests.FullName)
} finally {
    Pop-Location
}
