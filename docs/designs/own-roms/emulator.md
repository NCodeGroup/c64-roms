# C64 ROMs: Checks on an Emulator

An annex of [the ROMs' design](../own-roms.md). It says how a question that the [test machine](simulator.md) can't
answer is put to VICE, an emulator with its own models of the C64's chips, the 1541 and the tape deck, whose program for
the C64 is `x64sc`. Such a check is an agent's work
([ADR-1026](../../decisions/1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md), by which only a check
that needs real hardware is a person's). `./build/test.ps1` and CI run none of it.

## What It Needs

- **VICE.** `node tools/vice.mjs` prints where `x64sc` is and its version, or the command that installs it. That is
  Ubuntu's `vice`, in its multiverse component, with `xvfb` and `xauth`, which give `x64sc` a display on a machine
  without a screen. On 2026-12-23 the command installed VICE 3.9 on Ubuntu 26.04 and 3.7.1 on Ubuntu 24.04, each in a
  fresh container, and `SAVE` to a tape worked on both. `tools/vice.mjs` runs on Linux alone.
- **This repository's ROMs.** Ubuntu's package holds no ROM: its `README.Debian` says so, and none is among its files.
  `tools/vice.mjs` names a ROM of `artifacts/roms/` for each one the C64 and its drive run, so run `./build/build.ps1`
  first. VICE from elsewhere may bring Commodore's, and as it starts it loads those of other drives and of printers,
  which nothing that the tool starts runs. Nobody opens them.
- **No code of VICE's.** It is under the GPL: it is run, never read, copied or vendored.

## Running a Check

`tools/vice.mjs` starts a C64, waits for `READY.`, takes its steps in order and prints what they show. The comment at
its top lists the options and the steps. It exits 1 when a step fails, and prints the screen too when what a `wait` or
`ready` step waits for doesn't come within two minutes. It ends the `x64sc` it started and no other.

A program saved on a tape and the deck's motor after it, which takes about 10 seconds:

```shell
node tools/vice.mjs --tape saved.tap 'type 10 PRINT"HI"' 'type SAVE"HI",1' 'wait PRESS RECORD' 'deck record' ready \
  screen 'monitor m 1 1' 'monitor m c0 c0' 'deck stop' 'monitor m c0 c0'
```

A program loaded from a disk image, such as one `tools/d64-write.mjs` writes, into a 1541 that runs `dos1541.rom`:

```shell
node tools/vice.mjs --disk sample.d64 'type LOAD"SAMPLE",8' 'wait LOADING' ready 'type LIST' ready screen
```

- **The screen.** `wait` finds a text, in capitals or not, anywhere on the screen, one that was there before too, so
  wait for a text that only the step before it prints, or use `ready`.
- **Memory.** `monitor m c0 c0` prints a byte, `monitor > c0 01` writes one, and every other command of VICE's monitor
  works the same way. The C64 stands still while the monitor answers and runs on with the next step that waits.
- **Speed.** The C64 runs as fast as it can. Put `warp off` before a step whose result depends on how long it runs, such
  as how far a tape has come, because `run` counts this computer's milliseconds.

## The Tape

- **The image.** A TAP image of version 1 holds each pulse as a byte of 8 cycles, or as a 0 and the cycles in three
  bytes (VICE's manual, [The emulator file formats](https://vice-emu.sourceforge.io/vice_17.html), "The raw tape image
  format"). `x64sc` 3.9 opens none without data, so `--tape` makes a missing file with 64 short pulses, which a `SAVE`
  from the tape's start records over. An image that exists is changed by what is recorded on it.
- **The keys.** `deck` sends the monitor's `tapectrl`: 0 is STOP, 1 PLAY, 2 F.FWD, 3 REWIND and 4 RECORD. Without an
  image, RECORD moves nothing and leaves the sense line at 1. VICE lets a key up itself at the end of the tape.
- **The place.** `monitor tapeoffs` prints how far the tape has come.
- **The result.** At the end the tool takes the image out, which writes it to its file, and reads its pulses with
  `decodeTape` and `decodePrograms` of [the tape format](simulator.md#the-tape-format). It prints the pulses' lengths,
  each copy of a block, and each program with whether the C64's memory holds the same bytes at its addresses.

[What a check of `SAVE` showed](kernal.md#on-an-emulator) is in the KERNAL's annex.

## What It Doesn't Settle

- VICE is a model too. Where it and a published description differ, the check's record names both.
- `x64sc` 3.9 often aborts as it starts when it is given `-logfile`, so the tool doesn't pass it.
- What a real tape, deck or drive does, such as how a worn tape reads, needs one.
