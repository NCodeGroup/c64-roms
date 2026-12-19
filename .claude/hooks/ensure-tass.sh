#!/usr/bin/env bash
# Copyright © NCode Group
# SPDX-License-Identifier: MIT
#
# ensure-tass.sh - install the 64tass the ROMs are built with in a Claude Code cloud session.
#
# session-start.sh in this folder runs this file, from the SessionStart hook in .claude/settings.json (ADR-0017 in
# docs/decisions/project-template/). In a cloud session (CLAUDE_CODE_REMOTE is "true") with Node.js on PATH, it runs
# tools/tass-install.mjs with --install, which does nothing when the 64tass that TASS in tools/roms-build.mjs pins is
# already there, and otherwise installs Ubuntu's package of it or builds its source release, checked by its SHA-256.
# It does nothing on a developer's own machine, prints one line when it installs 64tass or fails, ending with the
# installer's last line, and always exits 0.
#
# This file belongs to the project: template updates leave it alone.

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
project="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
[ -f "$project/tools/tass-install.mjs" ] || exit 0
if ! command -v node >/dev/null 2>&1; then
    echo "ensure-tass: node is not on PATH, so 64tass is not installed; run node tools/tass-install.mjs --install."
    exit 0
fi

if node "$project/tools/tass-install.mjs" >/dev/null 2>&1; then
    exit 0
fi
if output="$(node "$project/tools/tass-install.mjs" --install 2>&1)"; then
    echo "ensure-tass: $(printf '%s\n' "$output" | tail -n 1)"
else
    echo "ensure-tass: 64tass was not installed: $(printf '%s\n' "$output" | tail -n 1)"
fi
exit 0
