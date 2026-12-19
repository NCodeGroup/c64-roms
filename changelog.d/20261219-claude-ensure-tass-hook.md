### Added

- A Claude Code cloud session installs the pinned 64tass at its start: `.claude/hooks/ensure-tass.sh` runs `node tools/tass-install.mjs --install`, which does nothing when that 64tass is already there, so the cloud environment's setup script needs no step for a tool only this repository uses ([#49](https://github.com/NCodeGroup/c64-roms/issues/49)).
