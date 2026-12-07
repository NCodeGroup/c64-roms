# 1001. The ROMs are built from this repository and released as checksummed files

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** The maintainers

## Context

- Commodore's ROMs can't be passed on, so an emulator or a web page that starts a C64 asks each person for them.
- The free sets that exist are under copyleft licences or lack a drive's ROM.
- Microsoft published its 6502 BASIC source under the MIT License, and Commodore 64 BASIC V2 descends from it.
- Emulators such as vc64web tell a ROM's kind by its size and first bytes.
- The repository's releases are immutable: a published release takes no further file.

## Decision

The four ROMs, the KERNAL, BASIC V2, the character set and the 1541 DOS, are built from `roms/` in this repository
under the MIT License, and each release attaches them with their SHA-256 checksums.

1. BASIC is ported from Microsoft's source, vendored byte for byte in `vendor/ms-basic/`, and changed into BASIC V2.
   The KERNAL, the 1541 DOS and the character set are written and drawn from the published interface.
2. No Commodore ROM, listing or disassembly is used or consulted, and no GPL or LGPL code is copied. No other
   project's ROMs or emulator are vendored, for tests either.
3. 64tass is the only outside build tool. Every other tool is a Node.js ES module that uses only Node's built-in
   modules, with PowerShell as glue.
4. The ROMs are tested on the project's own test machine in `tools/c64sim/`, on a PAL and an NTSC machine, with a
   sample disk the tests build. A person tries them in a real emulator.
5. Each ROM has its slot's exact size and begins with three bytes that vc64web's `RomFile::signatures` lists for that
   slot (`$94 $E3 $7B`, `$A9 $93 $20`, `$00 $3C $66` and `$97 $AA $AA`), never with `$FF`. `ROM_SIGNATURES` in
   `tools/roms-build.mjs` holds the table and its source's address, and the build writes no ROM that fails it.
6. `./build/build.ps1` writes a release's files to `artifacts/release/`: `kernal.rom`, `basic.rom`, `chargen.rom`,
   `dos1541.rom`, `NOTICE.md`, `LICENSE.txt` and `SHA256SUMS`, which holds a line for each of the other six, its
   SHA-256 as 64 lower-case hexadecimal digits, two spaces and its name, sorted by name. A project that ships the
   ROMs pins each file by that SHA-256 and ships `NOTICE.md` and `LICENSE.txt` with them. No built ROM is committed.
7. The Landing section says `release: tag`: the template's `tag-release.yml` tags a merged plan's version, and
   `.github/workflows/release-roms.yml` builds and tests at the tag, drafts the release, attaches the seven files
   and publishes it.

## Options considered

- **Vendor another project's free ROMs:** their licences are copyleft, and none has a drive's ROM.
- **A BASIC written from nothing:** more work, and none of Microsoft's tested arithmetic and string code.
- **Commit the built ROMs:** a committed image could differ from its sources.
- **`release: tag+release`:** the template's workflow publishes the release with no file, and an immutable release
  takes none afterwards.
- **Turn immutable releases off:** a release's files could then change after a project pinned them.
- **Vendor an emulator for the tests:** vc64web is under the GPL, and a browser would be needed to test.

## Consequences

- The project maintains ROM sources, a build and a test machine.
- Fidelity grows by phases, as [docs/designs/own-roms.md](../designs/own-roms.md) lays out.
- A fix may be needed when an emulator changes how it knows a ROM.
- The release's workflow is the project's to keep in step with the template's `tag-release.yml`.
- No test here plays a program in a real emulator: a project that ships the ROMs tests its own programs on them.

## References

- [docs/designs/own-roms.md](../designs/own-roms.md) and its annexes.
- ADR-0008, ADR-0021, ADR-0032 and ADR-0087 in [project-template/](project-template/README.md).
- Microsoft's 6502 BASIC repository, `microsoft/BASIC-M6502` on GitHub.
- [polewskm/c64-tank-wars#54](https://github.com/polewskm/c64-tank-wars/issues/54), where the ROMs were first
  written.
