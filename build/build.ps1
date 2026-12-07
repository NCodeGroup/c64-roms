# Copyright © NCode Group
# SPDX-License-Identifier: MIT

<#
.SYNOPSIS
    Build the ROMs. The repository holds no ROM source, so this builds nothing and says so.

.DESCRIPTION
    .github/workflows/ci.yml and AGENTS.md name this script as the build command. It exits 0, so CI passes while
    there is nothing to build.
#>
$ErrorActionPreference = 'Stop'
'Build: nothing to build. The repository holds no ROM source.'
exit 0
