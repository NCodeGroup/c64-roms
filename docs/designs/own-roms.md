# Design: C64 ROMs

- **Status:** In progress (phases 1 and 2 of 6 are built)
- **Date:** 2026-12-06
- **Issue:** none yet
- **Authors:** NCode Group

## Summary

A set of Commodore 64 ROMs the project owns and publishes under its MIT licence: the KERNAL, BASIC V2, the
character set and the 1541 drive's ROM. With them an emulator or a C64 starts, runs BASIC programs and loads from a
disk with no Commodore ROM. BASIC is a port of the source Microsoft published under the MIT License
([D2](#decisions)); the KERNAL, the drive's ROM and the character set are written and drawn here from the machine's
published interface ([D3](#decisions)); no line comes from a Commodore ROM ([D1](#decisions)). The target is
Commodore 64 BASIC V2 as programs and people know it, reached in phases, each stating what it checks
([D4](#decisions)).

## Goals and Non-Goals

- **G1.** An emulator given the four ROMs starts to BASIC's `READY.`, runs machine-code and BASIC programs, and
  loads them from a disk, a menu that loads another program included.
- **G2.** Every ROM is under the project's MIT licence, and a reader can check where each file comes from
  ([provenance](#provenance)).
- **G3.** A program written for a C64 finds the interface it expects: BASIC V2's statements, functions, tokens,
  error messages and number formats, the memory locations programs read and write, the vectors, the KERNAL's jump
  table, the screen editor and the serial bus.
- **G4.** Everything C64 Tank Wars, the game the ROMs were written for, uses works:
  [what C64 Tank Wars uses](#what-c64-tank-wars-uses).
- **G5.** The ROMs match Commodore 64 BASIC V2 in everything observable: behaviour, timings, entry points programs
  call, its known faults and undocumented features. Each [phase](#rollout-and-phases) says how far this has come, and
  phase 5 which timings the ROMs keep as their own.
- **G6.** `./build/build.ps1` builds every ROM from source with 64tass and Node.js, and `./build/test.ps1` tests
  them without a browser.
- **G7.** Emulators that recognise ROMs by their first bytes accept all four.

Non-goals: ROMs that are byte for byte Commodore's, which only copying gives; other machines (VIC-20, C128, PET);
fast loaders and cartridges beyond the start-up check for one.

## Context

Commodore's ROMs can't be passed on, so an emulator or a web page that starts a C64 asks each person for them. The
free sets that exist are under copyleft licences or lack a drive's ROM: the MEGA65 project's Open ROMs, under the
LGPL-3.0, start machine-code programs, but their BASIC doesn't run every BASIC V2 program and no 1541 ROM comes
with them. [C64 Tank Wars](https://github.com/NCodeGroup/c64-tank-wars), whose web version plays in vc64web, is the
first project that uses these ROMs.

Microsoft published the source of its 6502 BASIC, version 1.1, under the MIT License in 2025. It holds the
configuration built for Commodore's PET, which Commodore 64 BASIC V2 grew from. That makes a BASIC under the MIT
licence possible without writing a floating-point package and an interpreter from nothing, and with the same
arithmetic, string handling and faults.

Constraints:

- **Licence.** Only MIT-compatible code enters the ROMs. Commodore's ROMs and their disassemblies are neither.
- **Recognition.** vc64web tells a ROM's kind by its size and first three bytes, and treats ROMs with `$4F $52` at
  two addresses as another maker's. It starts the drive's CPU at `$EAA0`, whatever the drive ROM's reset vector holds.
  `ROM_SIGNATURES` in `tools/roms-build.mjs` holds the sizes and first bytes vc64web takes, the build writes no ROM
  that fails them, and the bytes stay even when vc64web loads by slot
  ([#54](https://github.com/NCodeGroup/c64-tank-wars/issues/54)).
- **The interface is public.** The memory map, the KERNAL's jump table, the vectors, the serial bus's protocol, the
  disk's format and the chips' registers are documented in manuals, books and datasheets. Programs depend on them,
  so the ROMs keep them.
- **Tools.** 64tass, at the version `TASS` in `tools/roms-build.mjs` pins, and Node.js build everything
  ([ADR-1001](../decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)).
  `tools/tass-install.mjs` installs that 64tass, and the build refuses any other version.

## Design

### The ROMs

| ROM | Bytes | Made from | Specified in |
| --- | --- | --- | --- |
| `basic.rom` | 8192 | `roms/basic/`: Microsoft's source, ported by `tools/basic-port.mjs`, then changed here | [basic.md](own-roms/basic.md) |
| `kernal.rom` | 8192 | `roms/kernal/`, written here, and the end of BASIC in `roms/basic/tail.asm` and `roms/basic/trig.asm` | [kernal.md](own-roms/kernal.md), [iec.md](own-roms/iec.md) |
| `chargen.rom` | 4096 | `roms/chargen/glyphs.txt`, drawn here, built by `tools/chargen-build.mjs` | [chargen.md](own-roms/chargen.md) |
| `dos1541.rom` | 16384 | `roms/dos1541/`, written here | [dos1541.md](own-roms/dos1541.md), [iec.md](own-roms/iec.md) |

`roms/c64.asm` assembles BASIC and the KERNAL as one program from `$A000` to `$FFFF`, because BASIC's last routines
live in the KERNAL ROM and each calls the other by name. `tools/roms-build.mjs` checks that 64tass is the version
it pins, runs it, cuts the two ROMs out, assembles the drive's ROM, builds the character set, checks each ROM's
size, first bytes and the two addresses above, and writes all four to `artifacts/roms/`. `./build/build.ps1` runs
it, and then `tools/roms-release.mjs`.

The set is named C64 ROMs. BASIC's banner reads `**** NCODE BASIC V2 ****`, the drive's version text
`NCODE DOS V1 1541` and the BASIC ROM's name at `$A004` `NCODEBAS`, after NCode Group, which makes them: they name
no other maker ([ADR-1003](../decisions/1003-the-roms-print-ncode-groups-name.md)).

### What C64 Tank Wars uses

| Iteration | Uses, or is expected to use |
| --- | --- |
| [#2](https://github.com/NCodeGroup/c64-tank-wars/issues/2), built | Assembly: a `SYS` line; `$01` set to `$36` with the KERNAL kept; `GETIN` and the keyboard buffer's count at `$C6`, which the KERNAL's interrupt fills; the NMI vector at `$0318` with `$F6BC`, `STOP` and the warm start at `$FE66` for RUN/STOP with RESTORE; the character ROM, copied with interrupts off. BASIC: `POKE`, `PEEK`, `GET`, `WAIT`, `PRINT` with control characters, `SIN`, `COS`, `SQR`, `ABS`, `INT`, `FOR`, `GOSUB`, `ON`, `READ`, `DATA`, `DIM`, arrays and strings, and the top of BASIC lowered through `$37/$38` with `CLR`. |
| [#9](https://github.com/NCodeGroup/c64-tank-wars/issues/9), built | The disk: `LOAD"*",8` typed by the page; the menu's `LOAD"name",8` and `RUN`, which it prints and starts through the keyboard buffer at `$0277` and `$C6`; the messages `LOAD` prints, on whose rows the menu counts; `$0291`; screen memory at `$0400`. |
| [#3](https://github.com/NCodeGroup/c64-tank-wars/issues/3) Terrain | A character set copied from the ROM at `$D000` with the interrupt off and `$01` switched, `$D018`, `INPUT`, `DIM`. |
| [#4](https://github.com/NCodeGroup/c64-tank-wars/issues/4) Wind, [#7](https://github.com/NCodeGroup/c64-tank-wars/issues/7) Weather | `RND`, arithmetic, number formats in `PRINT`. |
| [#5](https://github.com/NCodeGroup/c64-tank-wars/issues/5) Computer opponent | `SQR`, `ATN`, `LOG`, `EXP`, `TI` as a clock. |
| [#6](https://github.com/NCodeGroup/c64-tank-wars/issues/6) Sound | The SID through `POKE`: the ROMs touch it only at reset. |
| [#8](https://github.com/NCodeGroup/c64-tank-wars/issues/8) XC=BASIC | A compiled program's calls through the jump table, and whichever of BASIC's arithmetic routines its runtime calls at their published addresses ([phase 3](#rollout-and-phases)). |
| [#10](https://github.com/NCodeGroup/c64-tank-wars/issues/10) Weapons, money, players | More of BASIC's strings and arrays, `DEF FN`, a program that loads another, and, if scores are kept, writing to the disk ([phase 4](#rollout-and-phases)). |

### Releases

`tools/roms-release.mjs` copies the four ROMs, `roms/NOTICE.md` and `LICENSE.txt` into `artifacts/release/` and
writes `SHA256SUMS` there: a line for each of the six files, its SHA-256 as 64 lower-case hexadecimal digits, two
spaces and its name, sorted by name, which `sha256sum -c SHA256SUMS` checks. No built ROM is committed.
`roms/NOTICE.md` names the MIT License and `LICENSE.txt` in words and links no file, so it holds true beside the
release's other files as in the repository: `tools/roms-release.test.mjs` fails on a relative link in it.

A merged pull request whose description has a `Release:` line is tagged by `.github/workflows/tag-release.yml`.
`.github/workflows/release-roms.yml` follows it, in three jobs. The first finds the version tag at the run's commit.
The second builds and tests the ROMs at the tag with a token that only reads, and hands the seven files and the
notes `.template/Publish-Release.ps1 -Notes` writes to the third. The third is the only job that may write a
release, and it runs no build: it drafts the GitHub release, attaches the files and publishes it.
`tools/release-publish.mjs` holds what the first and third jobs decide, and its tests run it with a stand-in for
`gh`. The repository's releases are immutable, so the files are attached while the release is a draft.

Run workflow with the `dry-run` input builds and tests a tag and publishes nothing: the second job's artifact,
`release`, holds the seven files and the notes, and the third job is skipped, so the workflow as the default
branch has it can be tried on a tag, also one whose release is published, before a release depends on it.
`release-roms.yml` runs only after a run of `tag-release.yml` or by hand, so CI's `build-and-test` job lints every
workflow with actionlint, at the version `.github/actionlint/go.mod` pins and Dependabot moves, on each pull request.

A project that ships the ROMs downloads the files of one tag, pins each by the SHA-256 that release's `SHA256SUMS`
gives, and ships `NOTICE.md` and `LICENSE.txt` with them.

### Provenance

What may be used, and how:

1. **As code:** Microsoft's BASIC for the 6502 (`microsoft/BASIC-M6502`, MIT), vendored byte for byte in
   `vendor/ms-basic/` with its licence. Its copyright notice and licence text go wherever the ROMs go, in
   `roms/NOTICE.md`.
2. **As method and ideas, with credit:** Pascuals-BASIC and Pascual_DOS-1541 (both MIT): how to port Microsoft's
   source, and that a small free drive ROM is possible. No file of theirs is in the ROMs.
3. **As notes on the interface only:** the MEGA65 project's Open ROMs (LGPL-3.0) and vc64web (GPL-3.0). No code,
   table or data of theirs is copied.
4. **As facts:** published documentation of the interface: manuals, books and datasheets on the memory map, the
   jump table, the vectors, the character codes, the bus, the disk and the chips, and the words the machine prints.
   Programs and people depend on those words and on which rows they land, so the ROMs print the same ones. The
   statements of a short benchmark program whose time is published count here too: `tools/basic-benchmarks.mjs` runs
   them to compare the times, with its source named and no text of the article.
5. **As test data:** SingleStepTests' 65x02 tests (MIT), whose first 25 tests for each documented opcode of the 6502
   are vendored in `vendor/65x02/` with their licence, for `tools/c64sim-cpu.test.mjs` to run on the test machine's
   CPU. Nothing in the ROMs comes from them.
6. **Never:** Commodore's ROM images, their disassemblies and commented listings. They are not read while writing or
   reviewing this code, and are never in the repository, the build, the tests or a release. A person who has the images
   may run them beside these ROMs with [the comparison](own-roms/comparison.md), or a maintainer may have an agent do
   it, which reads the report and nothing else of the files. The report holds nothing of them but what its programs
   print.

Each source file's first comment says where it comes from. In `roms/basic/`, a change to Microsoft's code carries a
comment beginning `; C64:`. A test's expected output comes from published behaviour, never from a ROM image. Every
glyph is drawn here. "Commodore 64" names only the machine the ROMs are for.

### Verification

- **The test machine.** [`tools/c64sim/`](own-roms/simulator.md) is a C64, a 1541, a tape deck and an RS-232 peer in
  Node.js, with tests of its own on code and small ROMs the tests write.
- **ROM tests.** `tools/roms-*.test.mjs` run the ROMs on it: the KERNAL's routines by call, BASIC by typing programs and
  reading the screen, and the drive by loading from a sample disk the tests build, on a PAL and an NTSC machine, and the
  drive's side of the serial bus on the drive alone, with the test as the controller that pulls the lines.
  `tools/roms-kernal-serial-timing.test.mjs` holds the KERNAL's side to the published
  [serial bus timing](own-roms/iec.md#the-published-timings), and `tools/roms-dos-bus.test.mjs`
  [the drive's](own-roms/dos1541.md#the-published-timings). `./build/test.ps1` runs them all. A test that runs 64tass
  or reads the built ROMs is declared with `tassTest` or `romTest` from `tools/test-needs.mjs` in place of `node:test`'s
  `test`, and its file's top-level code that does either runs only when `needsTass()` or `needsRoms()` returns `false`,
  so `node --test tools/*.test.mjs` passes where `findTass()` finds no 64tass, skipping each such test with the reason
  unless the ROMs a `romTest` reads are in `artifacts/roms/`, while CI, which installs 64tass and sets `CI` to `true`,
  runs every test.
- **BASIC V2's published behaviour.** `tools/basic-conformance.mjs` holds a case for each keyword and operator, and for
  known faults, each with the published description its expected rows come from, and
  `tools/roms-basic-conformance.test.mjs` runs them and fails for a keyword without a case.
  `tools/roms-basic-abbreviations.test.mjs` types every published abbreviation and lists shifted letters behind `REM`,
  `tools/roms-basic-keys.test.mjs` answers `INPUT` and presses STOP, and `tools/roms-kernal-editor.test.mjs` types into
  the screen editor.
- **Published addresses.** `tools/addresses.mjs` holds the addresses of [addresses.md](own-roms/addresses.md) as data,
  and `tools/addresses.test.mjs` fails when the two differ, when a placed address or vector isn't where its row says,
  or when a row still `to place` has its label at its address, or its default in its vector.
- **Timings.** `node tools/timings.mjs` measures the ROMs on the test machine and prints each timing beside its published
  figure and the verdict. [timings.md](own-roms/timings.md) gives each figure's source, and `tools/timings.test.mjs`
  holds the clock and the cursor's blink to theirs, `LOAD` to the limits of
  [ADR-1008](../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md), and BASIC's speed to the two
  published times of whole programs that name their source.
- **Counted cycles.** [dos1541.md](own-roms/dos1541.md) and [iec.md](own-roms/iec.md) give cycle figures counted on the
  built ROMs, such as how soon the drive serves ATN, and [kernal.md](own-roms/kernal.md#the-tape) gives those between
  two pulses of a tape. The tests whose names start with "counted cycles", in `tools/roms-dos-bus.test.mjs`,
  `tools/roms-dos-encode.test.mjs`, `tools/roms-dos-status.test.mjs`, `tools/roms-kernal-serial-timing.test.mjs`,
  `tools/roms-kernal-tape-merge.test.mjs` and
  `tools/roms-kernal-tape-read.test.mjs`, count figures of the three annexes again and hold each to the annex's own
  words with `assertCounted` of `tools/annex-figures.mjs`. When a change of the ROMs' code moves one, its test fails and
  prints what the annex says and what it should say. It checks only the numbers, so the change that moves one, or the
  code under it, also rereads the text around it, in the annex, in the test's comment and in a decision record the
  change adds, and corrects what no longer holds. After `./build/build.ps1`,
  `node --test --test-name-pattern "^counted cycles" "tools/roms-*.test.mjs"` runs these tests alone. A figure with such
  a test needs no date. Where a routine's cycles depend on its data, the test runs the data that takes longest and the
  data that takes least, and the annex says which data each figure is for. Other tests hold other figures, as the
  annexes say beside them, and a figure that no test holds, such as the length of a loop, is checked against the
  routine's instructions by a change of that routine. In the rest of `kernal.md` and in another design document, a cycle
  figure counted on the built ROMs that a change adds has such a test too, or gives the date and the commit of `main` it
  was counted on, and then a change that edits the code behind it counts it again. In a decision record it gives that
  date and commit, and stays the count of its day. A figure worked out from a routine's instructions or taken from a
  published source names the routine or source and needs no test, date or commit.
- **An emulator.** `./build/test.ps1` runs none, so it needs neither a browser nor VICE. CI's `build-and-test` job plays
  the sample disk on the ROMs in VICE after the tests, on a PAL and an NTSC machine, with `tools/vice-sample-disk.mjs`
  ([ADR-1027](../decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md), by which a change that
  breaks that can't land). Any other question that the test machine can't answer, such as whether a tape that `SAVE`
  writes reads back on another model of the deck, is put to VICE by an agent with `tools/vice.mjs`, as
  [emulator.md](own-roms/emulator.md) says, and the result is recorded where it was asked for
  ([ADR-1026](../decisions/1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md), by which such a check is
  an agent's work). That answer settles the question, and a check is a person's only when no session can make it
  ([ADR-1043](../decisions/1043-a-check-is-a-persons-only-when-no-session-can-make-it.md)). A plan whose ROM change
  needs such a check before it lands says so in its Review checklist. A project that ships the ROMs plays its own
  programs on them in its own tests.
- **The comparison.** `node tools/roms-compare.mjs` types the same programs on these ROMs and on ROMs that a person
  supplies, on their own machine, prints the rows of the screen that differ, and swaps a tape between the two sets, at
  its own speed and off it, as [comparison.md](own-roms/comparison.md) says. That person runs it, or a maintainer has an
  agent run it there on the files the maintainer names, as
  [When an Agent Runs It](own-roms/comparison.md#when-an-agent-runs-it) says. The tests give it this repository's ROMs
  and bytes that they make up, and no other maker's ROM.

## Security Analysis

| Threat | Mitigation | What remains |
| --- | --- | --- |
| Code from a Commodore ROM, or from a GPL or LGPL project, enters the ROMs | The [provenance](#provenance) rules; each file's stated origin; `; C64:` comments on every change to the port; the review checklist of each plan | Trust in the people and agents who write the ROMs |
| The vendored Microsoft source differs from the published one | `tools/vendor-ms-basic.test.mjs` pins each file's SHA-256, and `./build/test.ps1` runs it | Trust in Microsoft's repository at the pinned commit |
| A released ROM differs from its sources | `release-roms.yml` builds the ROMs from the tagged commit, tests them and attaches them with `SHA256SUMS` before the release is published; a published release is immutable | Trust in the build tools and in GitHub |
| Code that runs in a release's build or tests changes a release | `release-roms.yml` builds and tests in a job whose token only reads; the job that may write a release runs no build, only `tools/release-publish.mjs`, which refuses a folder that isn't the seven files or whose `SHA256SUMS` doesn't match them; `tools/release-workflow.test.mjs` holds the workflow to that | The build job makes the files the release attaches: trust in the build tools and the pinned actions |
| A Commodore ROM ends up in the repository or a release | `artifacts/` is ignored, so no built file is committed; a release attaches only the files the build wrote; the review checklist of each plan | Trust in the people and agents who write the ROMs |
| A report of the comparison shares part of a Commodore ROM | `tools/roms-compare.mjs` prints typed lines, rows of the screen and which set loaded which tape at which multiple of its pulses, never an error of the test machine for a supplied ROM or a pulse of a tape it wrote; its programs are the repository's own, and `tools/roms-compare-programs.test.mjs` fails on one whose text, as typed, holds `PEEK`, `POKE`, `SYS`, `USR` or `WAIT` or sends a drive a command but `I0` ([ADR-1028](../decisions/1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), [ADR-1052](../decisions/1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md), [ADR-1059](../decisions/1059-the-comparison-also-plays-each-tape-off-its-speed.md)) | Trust in the review of each program added to it, which alone sees what the editing keys compose, and in the agent that a maintainer has run the tool, which reads nothing of the files but the report ([ADR-1043](../decisions/1043-a-check-is-a-persons-only-when-no-session-can-make-it.md)) |
| A program or disk image misuses the ROMs | The ROMs run inside an emulator or on a C64, and handle only what their user loads | None: the ROMs are no security boundary |

## Failure Modes

| Failure | Impact | Detection | Response |
| --- | --- | --- | --- |
| A region of the KERNAL outgrows its addresses | The build fails | 64tass names the region | Move routines to `kernal/pool.asm`, as [kernal.md](own-roms/kernal.md#layout) says |
| A line of the port was translated wrongly | BASIC miscalculates or crashes | The BASIC tests' arithmetic and printing | Fix `roms/basic/`, and `tools/basic-port.mjs` with a test |
| The drive's ROM works on the test machine and not in an emulator | A disk doesn't load there | CI's sample disk on VICE, or a report from a project that ships the ROMs | Make the test machine show the difference, then fix the ROM |
| An emulator update stops recognising a ROM | The emulator refuses the file | A try in the emulator, or such a report | Change the ROM's first bytes to what the emulator reads |
| A program behaves differently than on Commodore's ROMs | A game or tool fails | A report, or a later phase's tests | Add the case to the tests from published behaviour, then fix |
| BASIC and the KERNAL hold `$4F $52` at the two addresses | vc64web treats the set as another maker's | `tools/roms-build.mjs` fails | Move a byte |

## Decisions

- **D1.** The project has its own ROMs under MIT, built from `roms/`, with nothing from a Commodore ROM.
  Options: keep asking visitors for Commodore's ROMs; vendor another free set. Other sets are under copyleft
  licences or incomplete, and none plays the disk.
- **D2.** BASIC is Microsoft's published source, ported mechanically and then changed here to Commodore 64 BASIC V2.
  Options: write a BASIC from nothing, as the Open ROMs do; port Microsoft's. The port keeps the arithmetic and the
  faults programs rely on, and its licence is MIT.
- **D3.** The KERNAL, the drive's ROM and the character set are written and drawn here from the published interface.
  No MIT source for them exists that the project could build on with a provenance it can show.
- **D4.** Compatibility is with the interface, in phases. Phase 1 fixes the addresses the emulator, C64 Tank Wars and
  everyday programs use: the jump table, the vectors, the interrupt's exits, the start addresses. Later phases move
  further routines to their published addresses and match timings.
- **D5.** The ROMs are tested on a machine of the project's own in Node.js. CI also plays the sample disk on them in
  VICE, an emulator, and an agent checks there what else that machine can't answer. Options: test only in a browser;
  vendor an emulator for tests; leave the check to a person. A small machine keeps the tests in `./build/test.ps1`, fast
  and without a browser.
- **D6.** Each release attaches the four ROMs, their notices and `SHA256SUMS`, and a project that ships them pins
  each file by its SHA-256. Options: commit the built ROMs, which could differ from their sources.
- **D7.** The drive's ROM reads disks, formats one with `N:name,id` and clears one with `N:name`: C64 Tank Wars loads
  and never saves. The rest of writing is phase 4, and eleven records decide how. A sector's data block is encoded
  whole, written behind its header and read back. A format writes each track in one pass, with gaps of 9 bytes, and
  reads it back. A file's next sector is 10 further on its track and the directory's 3. ATN waits while the head writes,
  and work on the disk goes on at the step it left. A command is taken by its first letter and checked before it writes.
  An open tells a type from a mode by its letter, replaces a file after `@` and appends with `A`. The BAM's 140 bytes
  have RAM of their own, so each of the three channels reads or writes. A sector is taken on the disk before a closed
  file holds it, so a change that ends early leaves only what a validate removes. What writes stands behind the code
  that is timed, so the bus's code keeps its address. The change that writes reads the disk's id before it does. A write
  to a disk whose format byte names another DOS is error 73. Options: encode while writing; read back only a format's
  writes, or none; measure each track to size its gaps; drop a write as a read is dropped; check a command's whole word;
  read a mode only after the second comma; hold the BAM in a channel's buffer; erase a replaced file before the new one
  is written.
- **D8.** The sources live in `roms/`, the built ROMs in `artifacts/roms/`, and a release's files in
  `artifacts/release/`.

The decisions are recorded in
[ADR-1001](../decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), and D5's
check on VICE in [ADR-1026](../decisions/1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md) and
[ADR-1027](../decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md), CI's. D7's writing is
recorded in
[ADR-1018](../decisions/1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md), a
sector's write,
[ADR-1019](../decisions/1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md), a
format,
[ADR-1020](../decisions/1020-a-files-next-sector-is-10-further-on-its-track-and-the-directorys-3.md), the next
sector,
[ADR-1021](../decisions/1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md),
ATN during a write,
[ADR-1029](../decisions/1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md),
the commands,
[ADR-1030](../decisions/1030-an-open-tells-a-type-from-a-mode-by-its-letter-and-at-replaces.md),
an open's name,
[ADR-1034](../decisions/1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md),
the drive's RAM,
[ADR-1035](../decisions/1035-a-sector-is-taken-on-the-disk-before-a-closed-file-holds-it.md),
the order of a change's writes,
[ADR-1045](../decisions/1045-the-drives-new-code-stands-behind-the-code-that-is-timed.md),
where the code goes,
[ADR-1046](../decisions/1046-the-change-that-writes-reads-the-disks-id-and-write-sector-reads-nothing.md),
who reads the disk's id, and
[ADR-1050](../decisions/1050-a-write-to-a-disk-whose-format-byte-names-another-dos-is-error-73.md),
a disk of another format.

## Open Questions

- **Q1.** How tape and RS-232 fit the KERNAL's 8192 bytes beside phase 1's code. Decided in
  [ADR-1004](../decisions/1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md),
  with the tape in [ADR-1005](../decisions/1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md)
  and RS-232 in [ADR-1006](../decisions/1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md),
  for the stories of the epic of [phase 4](#rollout-and-phases), Devices,
  [#13](https://github.com/NCodeGroup/c64-roms/issues/13).
- **Q2.** What the comparison of phase 6 records about a Commodore ROM's behaviour, so that results can be shared
  without sharing anything of the ROM. Decided in
  [ADR-1028](../decisions/1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md)
  with [#15](https://github.com/NCodeGroup/c64-roms/issues/15), the story of [phase 6](#rollout-and-phases): the lines
  typed and the rows of text that differ on the screen, and nothing else of the ROM.
  [ADR-1052](../decisions/1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md) adds which set loaded a tape
  that the other saved, and [ADR-1059](../decisions/1059-the-comparison-also-plays-each-tape-off-its-speed.md) at which
  multiples of the lengths of its pulses.
- **Q3.** Which of BASIC's routines XC=BASIC's runtime calls. Decided with
  [#8](https://github.com/NCodeGroup/c64-tank-wars/issues/8): XC=BASIC 2 calls 21 ROM addresses outside the jump
  table, and XC=BASIC 3 uses `$E566`, `$EA7E`, `$EA81` and `jmp ($A002)`. Both are under the MIT License
  ([XC=BASIC's Runtime](own-roms/addresses.md#xcbasics-runtime)).

## Rollout and Phases

Phases 1 and 2 are built: the test machine, the four ROMs, the build tool, the release's files, and the tests that hold
BASIC V2 to its published descriptions. Each phase below is a
release; its epic is filed when the phase before it lands, except phase 4's,
[#13](https://github.com/NCodeGroup/c64-roms/issues/13), which is filed beside the work of phases 2 and 3,
[#11](https://github.com/NCodeGroup/c64-roms/issues/11) and
[#12](https://github.com/NCodeGroup/c64-roms/issues/12), because their code and phase 4's share the KERNAL's free
bytes ([ADR-1004](../decisions/1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md)).
Phase 5's epic, [#14](https://github.com/NCodeGroup/c64-roms/issues/14), is filed beside the work of the phases
before it too. Phase 6 is one story, [#15](https://github.com/NCodeGroup/c64-roms/issues/15), with no epic, and its tool
ships in no release.

1. **A disk's programs load and run.** The four ROMs, the test machine, and the tests of the KERNAL, of BASIC V2's
   statements, functions, errors and number formats, and of the disk, on PAL and NTSC.
2. **BASIC V2, statement by statement.** A test for every statement, function, operator and error, for the
   screen editor's keys and modes, and for each known fault and undocumented feature of BASIC V2, one by one, from
   published descriptions ([Verification](#verification)).
3. **Published addresses.** BASIC's and the KERNAL's documented entry points, such as the arithmetic routines
   machine-code programs call, sit at their published addresses, and every vector's default is the published one.
   [addresses.md](own-roms/addresses.md) lists each address and the story that places it; the epic is
   [#12](https://github.com/NCodeGroup/c64-roms/issues/12).
4. **Devices.** The drive writes: `SAVE`, files opened for writing or appending, a replace with `@`, and the
   commands that format, scratch, rename, copy and validate. Programs on tape and RS-232 in the KERNAL, within the
   free bytes that
   [ADR-1004](../decisions/1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md)
   shares out; its epic is [#13](https://github.com/NCodeGroup/c64-roms/issues/13).
5. **Timings.** The clock, the cursor's blink, a held key's repeat and BASIC's speed match their published figures on
   PAL and NTSC, by the rule of
   [ADR-1007](../decisions/1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md):
   a counted figure exactly and a timed one within 10%. The ROMs keep their fast start and their own `LOAD` speed, held
   within 25% of the published times, and the interrupt's length is reported without a target
   ([ADR-1008](../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md)).
   [timings.md](own-roms/timings.md) lists each figure, what the ROMs measure and the verdict. The epic is
   [#14](https://github.com/NCodeGroup/c64-roms/issues/14), filed beside the work of the phases before it.
6. **Comparison.** A tool that a person who owns Commodore's ROMs runs on their own machine, which plays the same
   programs on both sets and reports each difference: `node tools/roms-compare.mjs`, as
   [comparison.md](own-roms/comparison.md) says. No Commodore ROM enters the repository for it, and
   [ADR-1028](../decisions/1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md)
   decides that its report holds the typed lines and the text they leave, and nothing else of a ROM. The tool also
   saves a program on tape with each set and loads each tape with both
   ([ADR-1052](../decisions/1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md), by which the report says
   which set loaded which tape), also while the tape runs fast or slow
   ([ADR-1059](../decisions/1059-the-comparison-also-plays-each-tape-off-its-speed.md), by which it says so for each of
   15 speeds). The story is [#15](https://github.com/NCodeGroup/c64-roms/issues/15).

## References

- Microsoft's BASIC for the 6502: <https://github.com/microsoft/BASIC-M6502>, MIT.
- SingleStepTests' 65x02 tests: <https://github.com/SingleStepTests/65x02>, MIT.
- Pascuals-BASIC, <https://github.com/Pascual-Candel-Palazon/Pascuals-BASIC>, and Pascual_DOS-1541, MIT.
- The MEGA65 project's Open ROMs: <https://github.com/MEGA65/open-roms>, LGPL-3.0.
- vc64web: <https://github.com/vc64web/virtualc64web>, GPL-3.0.
- VICE: <https://vice-emu.sourceforge.io/>, under the GPL.
- The annexes: [basic.md](own-roms/basic.md), [kernal.md](own-roms/kernal.md), [iec.md](own-roms/iec.md),
  [dos1541.md](own-roms/dos1541.md), [chargen.md](own-roms/chargen.md), [simulator.md](own-roms/simulator.md),
  [emulator.md](own-roms/emulator.md), [timings.md](own-roms/timings.md), [addresses.md](own-roms/addresses.md),
  [comparison.md](own-roms/comparison.md).
- The [1541 disk format](http://unusedino.de/ec64/technical/formats/d64.html) and the
  [64tass manual](https://tass64.sourceforge.net/).
- The published manuals plans cite for what the KERNAL, the serial bus and the 1541's DOS do, by title, year and
  address, with the pages plans have used. The Commodore 1541 Disk Drive User's Guide (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: "Reading the Error
  Channel", page 18; BLOCK-ALLOCATE, pages 30-31; the first program under "Using Relative Files", page 39. The
  Commodore 64 Programmer's Reference Guide (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>:
  STATUS, pages 84-85; CHKIN, page 275; CHKOUT, page 276; CIOUT, page 279; CLOSE, page 281; LOAD, page 286; OPEN,
  page 289; READST, page 292; SAVE, pages 293-294; the KERNAL's error codes, page 306; the serial bus's timing,
  pages 364 and 365; DEVICE NOT PRESENT among the error messages, page 400. Jim Butterfield, "How The VIC/64 Serial Bus
  Works", COMPUTE! issue 38 (July 1983), pages 178-184, <https://archive.org/details/1983-07-compute-magazine>. For the
  tape, Raeto Collin West, *Programming the Commodore 64: The Definitive Guide*, revised edition (COMPUTE! Publications,
  1987), <https://archive.org/details/computes-programming-the-commodore-64-the-definitive-guide-revised-edition>, pages
  69, 70, 466, 467 and 475, and Jim Butterfield's answer in COMPUTE! issue 46 (March 1984), page 10, "64 Tape LOADs With
  Supermon",
  <https://www.atarimagazines.com/compute/issue46/005_1_READERS_FEEDRACK_64_Tape_LOADs_With_Supermon.php>. The pages are
  those printed in the copies at these addresses.
- The published descriptions the tests of BASIC V2 and the screen editor cite, each test with its own page. The
  Programmer's Reference Guide named above: the vocabulary of BASIC, and the screen editor's keys on pages 72 to 75.
  Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>. C64-Wiki,
  <https://www.c64-wiki.com/wiki/BASIC>, and its page for each keyword, and its German page on `GET`,
  <https://www.c64-wiki.de/wiki/GET>. Wikipedia, "Commodore BASIC",
  <https://en.wikipedia.org/wiki/Commodore_BASIC>, and "PETSCII", <https://en.wikipedia.org/wiki/PETSCII>. COMPUTE!,
  issue 67 (December 1985), "Refurbish Your 64",
  <https://www.atarimagazines.com/compute/issue67/333_1_Refurbish_Your_64.php>.
- The published documents the annexes cite for the 1541's hardware. The 1540/1541 Service Manual (Commodore, November
  1985, part number 314002-01),
  <https://archive.org/details/Service_Manual_1540-1541_Disk_Drive_1985-11_Commodore_PN-314002-01>: "The Serial
  Interface" under "1541 Circuit Theory". The R6522 Versatile Interface Adapter data sheet (Rockwell), as the text at
  <https://ist.uwaterloo.ca/~schepers/MJK/ascii/6522-via.txt>: the IRQ output, the peripheral control register, the
  interrupt flag register and the interrupt enable register. The page "VIA 6522" of the C-64 Workshop,
  <https://ist.uwaterloo.ca/~schepers/MJK/via.html>, which marks itself as not verified: the IRQ output's connection in
  the 1541.
- The published documents the records of D7 cite for the disk's layout, the drive's registers and its errors. Peter
  Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>, and "G64 (raw GCR binary representation of a 1541 diskette)",
  revision 1.9, <https://ist.uwaterloo.ca/~schepers/formats/G64.TXT>. "Commodore 1541 drive memory map",
  <https://sta.c64.org/cbm1541mem.html>: `$0069`, `$006A`, `$1C00`, `$1C01`, `$1C03` and `$1C0C`. The 1541 User's
  Guide named above: the directory and the BAM, pages 9 and 10; the save with replace, page 12; the disk commands,
  pages 15 to 18; CLOSE, page 19; opening a file, page 20; the directory's entry, page 26; the blocks of a blank
  diskette, page 28; Appendix B's errors, pages 52 to 56. The Commodore 1541-II Disk Drive User's Guide (Commodore,
  1986), <https://archive.org/details/1541-IIUsersGuide>: formatting, pages 15 to 17; patterns, pages 22 and 23; the
  command channel, page 28; the save with replace, page 30; the commands, pages 31 to 40; opening a file and the
  append, pages 43 to 46; closing a file, page 48; Appendix B's errors, pages 83 to 86; an entry's bytes, page 91;
  the chart of commands, page 92. The Disk Drive User's Guide 1571, second edition (Commodore, August 1985),
  <https://archive.org/details/1571UsersGuide>, for DOS 3.0: a command's 41 characters, pages 22 and 28; RENAME,
  page 30; opening a file, page 41; error 32, page 100.
- The published documents the test machine's annex cites for the drive's writing, with the drive memory map and the
  R6522 data sheet named above. Ruud Baltissen, "1541: Transferring data", Ruud's Commodore Site,
  <http://baltissen.org/newhtm/1541a.htm>: CB2 of the second VIA starts the writing, the shift register takes port A's
  byte each time eight bits are counted, byte-ready comes from that count, sync occurs only while reading, and a
  write-protected disk lets no current through the head. Michael Steil, "Visualizing Commodore 1541 Disk Contents – Part
  2: Errors", pagetable.com, <https://www.pagetable.com/?p=1356>: the bits where a write begins are unstable when read.
- The published documents that [ADR-1039](../decisions/1039-the-homing-ends-on-phase-0-and-the-test-machines-head-follows-the-phase.md), by
  which the homing ends on phase 0, cites for the 1541's stepper. Richard Immers and Gerald G. Neufeld, *Inside
  Commodore DOS* (Datamost, 1984), <https://www.pagetable.com/docs/Inside%20Commodore%20DOS.pdf>, of which only the
  prose is read, never its analysis of Commodore's ROM: the stop of track 1, chapter 3; the stepper's bits, page 194;
  the phase of each track, page 195. Michael G. Peltier, *Commodore 1541 Troubleshooting & Repair Guide* (Howard W.
  Sams, 1985),
  <https://archive.org/stream/Commodore_1541_Troubleshooting_and_Repair_Guide/Commodore_1541_Troubleshooting_and_Repair_Guide_djvu.txt>:
  the track No. 1 stop, page 18; the track select circuit, page 24. Wikipedia, "Stepper motor",
  <https://en.wikipedia.org/wiki/Stepper_motor>: a stepper's torque repeats every four steps.
- C64 Tank Wars: <https://github.com/NCodeGroup/c64-tank-wars>.
