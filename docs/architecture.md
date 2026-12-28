# Architecture

How C64 ROMs is built: four Commodore 64 ROMs, the KERNAL, BASIC V2, the character set and the 1541 DOS, assembled
from `roms/` and released as checksummed files. [The ROMs' design](designs/own-roms.md) specifies each ROM in an
annex of its own; [assurance-case.md](assurance-case.md) explains why the design meets its security requirements.

## Components

```mermaid
flowchart LR
  vendor["vendor/ms-basic/: Microsoft's BASIC source"] --> port["tools/basic-port.mjs, run once"]
  port --> roms["roms/: the ROMs' sources"]
  roms --> build["./build/build.ps1: tools/roms-build.mjs and 64tass"]
  build --> built["artifacts/roms/: the four ROMs"]
  built --> test["./build/test.ps1: the ROMs on tools/c64sim/"]
  built --> collect["tools/roms-release.mjs"]
  collect --> files["artifacts/release/: the seven files"]
  files --> publish["release-roms.yml: the GitHub release"]
```

Each component of the diagram, and the tools and workflow around it, has a role below.

| Component | Role |
| --- | --- |
| `roms/basic/` | BASIC V2: Microsoft's source as `tools/basic-port.mjs` ported it, then changed here, each change under a `; C64:` comment ([basic.md](designs/own-roms/basic.md)) |
| `roms/kernal/` | The KERNAL, written here from the C64's published interface ([kernal.md](designs/own-roms/kernal.md), [iec.md](designs/own-roms/iec.md)) |
| `roms/c64.asm` | Assembles BASIC and the KERNAL as one program from `$A000` to `$FFFF`, because each calls the other by name |
| `roms/chargen/glyphs.txt` | The character set, drawn here ([chargen.md](designs/own-roms/chargen.md)) |
| `roms/dos1541/` | The 1541 drive's DOS, written here from the drive's published hardware and disk format ([dos1541.md](designs/own-roms/dos1541.md), [iec.md](designs/own-roms/iec.md)) |
| `roms/NOTICE.md` | The project's and Microsoft's copyright notices, which go wherever the ROMs go |
| `vendor/ms-basic/` | Microsoft's BASIC for the 6502, byte for byte with its licence, pinned by SHA-256 in `tools/vendor-ms-basic.test.mjs`; no build step reads it |
| `vendor/65x02/` | A subset of SingleStepTests' MIT-licensed 6502 tests with their licence, which `tools/vendor-65x02.mjs` downloads and `tools/c64sim-cpu.test.mjs` runs on the test machine's CPU, pinned by SHA-256 in `tools/vendor-65x02.test.mjs` |
| `tools/basic-port.mjs` | Ports `vendor/ms-basic/m6502.asm` to 64tass, mechanically; its output, changed, is `roms/basic/basic.asm`, `roms/basic/tail.asm` and `roms/basic/trig.asm` |
| `tools/roms-build.mjs` | Checks that 64tass is the version `TASS` pins, runs it on `roms/c64.asm` and `roms/dos1541/dos1541.asm`, builds the character set with `tools/chargen-build.mjs`, checks each ROM's size and first bytes against `ROM_SIGNATURES`, and writes the four ROMs to `artifacts/roms/` |
| `tools/tass-install.mjs` | Says whether the 64tass `TASS` pins is there, and with `--install` installs it: Ubuntu's package where `apt-get` offers that version; on Windows, its Windows build, checked by its SHA-256 and extracted with Windows' own `tar` into the user's cache folder; elsewhere its source release, checked by its SHA-256 and built into the user's cache folder |
| `tools/roms-release.mjs` | Copies the four ROMs, `roms/NOTICE.md` and `LICENSE.txt` into `artifacts/release/` and writes `SHA256SUMS`, the SHA-256 of each |
| `tools/c64sim/` | The test machine: a C64 and a 1541 in Node.js that the ROM tests run the built ROMs on, as a PAL and an NTSC machine ([simulator.md](designs/own-roms/simulator.md)) |
| `tools/vice.mjs` | Runs the built ROMs on VICE's `x64sc`, for a check that needs an emulator, and with `--install` installs it on Ubuntu; no test `./build/test.ps1` runs needs it ([emulator.md](designs/own-roms/emulator.md)) |
| `tools/vice-sample-disk.mjs` | Plays the sample disk on the built ROMs with `tools/vice.mjs`, as a PAL and an NTSC machine, and compares what the screen shows; CI runs it on every pull request |
| `tools/vice-short-bits.mjs` | Has a talker in machine code, `tools/fixtures/short-bits.asm`, send the drive the shortest bits the serial bus allows, on VICE with `tools/vice.mjs`, and compares the drive's status and memory with what it sent ([emulator.md](designs/own-roms/emulator.md#short-bits-on-the-bus)) |
| `tools/roms-compare.mjs`, `tools/roms-compare-programs.mjs`, `tools/roms-compare-tapes.mjs` | Types the same programs on the built ROMs and on ROMs that a person supplies on their own machine, prints the rows of the screen that differ, swaps a tape between the two sets, at its own speed and off it, and, with `--tapes`, has both read tapes that it makes; no test and no CI job gives it another maker's ROM ([comparison.md](designs/own-roms/comparison.md)) |
| `tools/basic-tokenize.mjs`, `tools/d64-write.mjs`, `tools/fixtures/` | Make the sample disk the drive's tests and `tools/vice-sample-disk.mjs` load: the BASIC listings in `tools/fixtures/`, tokenized into programs on a `.d64` image |
| `tools/*.test.mjs` | The tests `./build/test.ps1` runs: the tools, the test machine, the vendored files' pins, the release workflow's rules, and the ROMs on the test machine |
| `build/build.ps1`, `build/test.ps1` | The build and test commands, PowerShell glue that runs the Node.js tools |
| `tools/release-publish.mjs` | What `release-roms.yml` decides and does with `gh`: which tag a run publishes, and the draft release it attaches the files to and publishes |
| `.github/workflows/release-roms.yml` | Builds and tests the ROMs at each version tag and publishes its GitHub release with the seven files of `artifacts/release/` |

## Design Rules

- **Provenance.** Every file is written here, or comes from a source whose licence allows it under the MIT License
  and is kept with that licence, and each source file's first comment says where it comes from. No Commodore ROM
  image, listing or disassembly is read to write, build or test the ROMs, and no GPL or LGPL code is copied
  ([provenance](designs/own-roms.md#provenance)).
- **One outside tool.** 64tass is the only outside build tool. Every other tool is a Node.js ES module that uses
  only Node's built-in modules, with PowerShell 7 as glue in `build/`
  ([ADR-1001](decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)).
- **Each ROM is checked before it is written.** `tools/roms-build.mjs` writes no ROM whose size and first three
  bytes aren't what vc64web takes for its slot, and the assembly fails when a memory region outgrows its addresses.
- **Nothing built is committed.** `artifacts/` is ignored, and a release attaches only the files the build wrote at
  its tag.
- **Tests from published behaviour.** A test's expected output comes from published behaviour, never from a ROM
  image, and no test needs a browser, an emulator or another project's ROMs.
- Decisions the design rests on are recorded in [decisions/](decisions/README.md).

## Build and Release

CI, `.github/workflows/ci.yml`, runs on every pull request and every push to the default branch. Its `build-and-test`
job checks the decision index and the file headers, lints every workflow with actionlint, installs 64tass with
`tools/tass-install.mjs`, runs `./build/build.ps1` and `./build/test.ps1`, and then installs VICE with `tools/vice.mjs`
and plays the sample disk on the built ROMs with `tools/vice-sample-disk.mjs`, so ROMs that don't play it there can't
land ([ADR-1027](decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md)); its 64tass from source job
builds the pinned 64tass from its source release, as `tools/tass-install.mjs` does where Ubuntu's archive offers no
package of that version; its 64tass on Windows job installs the pinned 64tass's Windows build on a Windows runner, as
`tools/tass-install.mjs` does on Windows, and runs `tools/tass-install.test.mjs`, whose test of Windows' own `tar` runs
only on Windows; its Markdown checks job checks every relative link.

A Claude Code cloud session installs the pinned 64tass at its start: `.claude/hooks/session-start.sh` runs
`.claude/hooks/ensure-tass.sh`, which runs `tools/tass-install.mjs --install`, so the environment's setup script needs
no step for a tool only this repository uses.

`AGENTS.md`'s Landing section says `release: tag`: once a pull request whose description has a `Release:` line
merges, `.github/workflows/tag-release.yml` runs CI on the merge commit and tags it with that version
([ADR-0016](decisions/project-template/0016-releases-are-tagged-and-published-when-their-pull-request-merges.md)).
`.github/workflows/release-roms.yml` follows that run in three jobs:

1. **Find the tag** runs `tools/release-publish.mjs find`, which names the version tag at the run's commit, or, in
   a run started by hand, the tag given, when its commit is on the default branch.
2. **Build and test at the tag** checks the tag out, runs `./build/build.ps1` and `./build/test.ps1`, and uploads
   the seven files of `artifacts/release/` and the release's notes. Its token only reads, and none of its steps is
   given one.
3. **Attach and publish**, the only job that may write, runs no build: `tools/release-publish.mjs publish` drafts
   the release, attaches the files, which must be the seven with a `SHA256SUMS` that matches them, and publishes
   it. A published release can't change
   ([ADR-0028](decisions/project-template/0028-github-releases-are-immutable-and-their-tags-signed.md)).

Run workflow with `dry-run` builds and tests a tag and publishes nothing. `tools/release-workflow.test.mjs` holds the
workflow to these rules, and [the design's releases](designs/own-roms.md#releases) say what a project that ships the
ROMs downloads.
