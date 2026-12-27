# 1027. CI plays the sample disk on VICE before a change lands

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Refines:** project-template ADR-0008, for VICE alone, which comes at the version the runner's Ubuntu offers
- **Amends:** 1001, 1026

## Context

- The ROMs' tests run on the project's own test machine, which is written from the same descriptions as the ROMs, so a
  fault in how they were read shows on neither.
  [ADR-1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md) has an agent put such a question to VICE,
  an emulator, when a plan asks one. A change whose plan asks none lands on the test machine's word alone.
- Item 6 of that record says that CI runs no emulator, and leaves whether a CI job should to
  [#10](https://github.com/NCodeGroup/c64-roms/issues/10).
- `tools/vice.mjs` starts VICE's `x64sc` without a screen, types lines and reads the screen, and exits 1 when what it
  waits for doesn't come.
- The default branch's ruleset requires four checks: `build-and-test`, `Markdown checks`, `Dependency review` and
  `Code review pin` (read on 2026-12-27). A merge queue waits for the required checks and for no other.
- `build-and-test` builds the ROMs on `ubuntu-latest`. On 2026-12-26 that was Ubuntu 26.04, and the job took three and a
  half minutes. `tag-release.yml` runs the same workflow on a commit before it tags it.
- Ubuntu 26.04 offers VICE 3.9 in its multiverse component, as a package without ROMs. On 2026-12-27, in a container of
  it with four processors, installing VICE took about 20 seconds, and playing the disk as below took 22 to 25 seconds
  for both machines: all 28 runs one after another passed, and all 48 runs with six at once.

## Decision

CI's `build-and-test` job installs VICE and plays the sample disk on the ROMs it has just built, as a PAL and an NTSC
machine, so a change that breaks that can't land.

1. **The steps stand in `build-and-test`,** after the build and the tests, and run every time: no path filter, no
   condition and no `continue-on-error`.
2. **`tools/vice-sample-disk.mjs` plays the disk** through `tools/vice.mjs`: it lists the directory, loads and runs
   `MENU` as the disk's first program and takes its first entry, and loads and runs `SAMPLE` and `SAMPLE BASIC`. It
   compares rows of the screen with the directory of the disk that `tools/c64sim/sample-disk.mjs` writes and with what
   the listings in `tools/fixtures/` print by BASIC V2's published rules, and leaves out the rows whose numbers `RND`
   and `FRE` give, which no published figure fixes. A plan that changes a listing changes the tool's `STEPS` with it.
3. **VICE comes from Ubuntu's archive,** whose signatures `apt-get` checks. `node tools/vice.mjs --install` installs the
   version that the runner's Ubuntu offers, and the job's log names it.
   [ADR-0008](project-template/0008-external-inputs-are-pinned-and-kept-current.md), by which every external input is
   pinned, isn't followed for it: VICE checks the ROMs and makes no file of a release.
4. **Nothing of VICE's enters the repository or a release.** It is under the GPL. A run fetches it, runs it and drops it
   with the runner: it is never read, copied, vendored, cached or attached, and `release-roms.yml`, which builds a
   release's files, neither installs nor runs it.
5. **`./build/test.ps1` runs no emulator,** so a machine without VICE runs every test. A question the sample disk
   doesn't answer, such as one on the tape, is still put to VICE as ADR-1026 says.

This replaces item 6 of ADR-1026 where it says that CI runs no emulator, and the last consequence of
[ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), which has the ROMs built
and tested here, where it says that nothing here plays a program in a real emulator.

## Options considered

- **A pinned vc64web, fetched as the job runs.** It runs in a browser that the job would have to drive through a dialog
  that picks ROMs, and it gives no monitor to read the screen by, as ADR-1026 found. Rejected.
- **A job of its own.** A merge queue doesn't wait for it until a person adds it to the ruleset, and it would build the
  ROMs again. Rejected.
- **Only when `roms/` changes.** The tools that build the ROMs and the sample disk matter as much, and the steps took
  under a minute in the container above. Rejected.
- **One pinned version of the package,** as of 64tass. An Ubuntu release offers one version, so the pin would fail the
  job when `ubuntu-latest` moves to the next, and VICE changes no byte that ships. Rejected.
- **A test in `./build/test.ps1`.** Every machine that runs the tests would need VICE, and `tools/vice.mjs` runs on
  Linux alone. Rejected.

## Consequences

- ROMs that don't start, list a disk, or load and run its programs on VICE fail a required check, and no version is
  tagged on them.
- When Ubuntu's archive doesn't answer, or a new VICE behaves differently, pull requests and tags wait until it answers
  or `tools/vice.mjs` follows.
- VICE is a model too, so a pass is evidence of an emulator, not of a C64.

## References

- [emulator.md](../designs/own-roms/emulator.md), how a check on VICE runs, and [the design's
  verification](../designs/own-roms.md#verification).
- `.github/workflows/ci.yml`, `tools/vice-sample-disk.mjs` and `tools/vice.mjs`.
- VICE, <https://vice-emu.sourceforge.io/>.
