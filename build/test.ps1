# Copyright © NCode Group
# SPDX-License-Identifier: MIT

<#
.SYNOPSIS
    Test the ROMs. The repository holds no ROM source and no test, so this tests nothing and says so.

.DESCRIPTION
    .github/workflows/ci.yml and AGENTS.md name this script as the test command. It exits 0, so CI passes while
    there is nothing to test.
#>
$ErrorActionPreference = 'Stop'
'Test: nothing to test. The repository holds no ROM source and no test.'
exit 0
