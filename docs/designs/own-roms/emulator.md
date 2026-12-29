# C64 ROMs: Checks on an Emulator

An annex of [the ROMs' design](../own-roms.md). It says how a question that the [test machine](simulator.md) can't
answer is put to VICE, an emulator with its own models of the C64's chips, the 1541 and the tape deck, whose program for
the C64 is `x64sc`. Such a check is an agent's work, in the cloud as on a person's own machine
([ADR-1026](../../decisions/1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md)), and its answer settles
the question ([ADR-1043](../../decisions/1043-a-check-is-a-persons-only-when-no-session-can-make-it.md), by which a
check is a person's only when no session can make it). CI plays the sample disk there [before a change lands](#in-ci),
and `./build/test.ps1` runs none of it.

## What It Needs

- **VICE.** `node tools/vice.mjs` prints where `x64sc` is and its version, or the command that installs it, which
  `node tools/vice.mjs --install` runs where `x64sc` or `xvfb-run` is missing. That is Ubuntu's `vice`, in its
  multiverse component, with `xvfb` and `xauth`, which give `x64sc` a display on a machine without a screen. On
  2026-12-23 the command installed VICE 3.9 on Ubuntu 26.04 and 3.7.1 on Ubuntu 24.04, each in a fresh container, and
  `SAVE` to a tape worked on both. `tools/vice.mjs` runs on Linux alone.
- **This repository's ROMs.** Ubuntu's package holds no ROM: its `README.Debian` says so, and none is among its files.
  `tools/vice.mjs` names a ROM of `artifacts/roms/` for each one the C64 and its drive run, so run `./build/build.ps1`
  first. VICE from elsewhere may bring Commodore's, and as it starts it loads those of other drives and of printers,
  which nothing that the tool starts runs. Nobody opens them.
- **No code of VICE's.** It is under the GPL: it is run, never read, copied or vendored.

## Running a Check

`tools/vice.mjs` starts a C64, waits for `READY.`, takes its steps in order and prints what they show. The comment at
its top lists the options and the steps. It exits 1 when a step fails, and prints the screen too when a `row` step finds
no such row, or what a `wait`, `ready` or `sent` step waits for doesn't come within two minutes. It ends the `x64sc` it
started and no other.

A program saved on a tape and the deck's motor after it, which takes about 10 seconds:

```shell
node tools/vice.mjs --tape saved.tap 'type 10 PRINT"HI"' 'type SAVE"HI",1' 'wait PRESS RECORD' 'deck record' ready \
  screen 'monitor m 1 1' 'monitor m c0 c0' 'deck stop' 'monitor m c0 c0'
```

A program loaded from a disk image, such as one `tools/d64-write.mjs` writes, into a 1541 that runs `dos1541.rom`:

```shell
node tools/vice.mjs --disk sample.d64 'type LOAD"SAMPLE",8' 'wait LOADING' ready 'type LIST' ready screen
```

A routine that no BASIC command reaches, called by a few bytes that the check writes: here `JSR $FFF3`, the KERNAL's
`IOBASE`, then `STX $C200`, `STY $C201` and `RTS`. The last step prints `00 dc`, the address `$DC00`, low byte first:

```shell
node tools/vice.mjs 'monitor > c000 20 f3 ff 8e 00 c2 8c 01 c2 60' 'type SYS49152:PRINT 6*7' 'wait 42' ready \
  'monitor m c200 c201'
```

- **The screen.** `wait` finds a text, in capitals or not, anywhere on the screen, one that was there before too, so
  wait for a text that only the step before it prints, or use `ready`. `row` runs nothing and fails unless a row is its
  text and nothing more, spaces at the row's start included.
- **The keys.** After `type`, wait for a text that the line brings before `ready`: on a slow computer `ready` can find
  BASIC waiting before the line is typed. `type` ends its line with RETURN. Keep the line within 79 characters, the
  prompt of an `INPUT` included. After an 80th the cursor stands on a new line, and RETURN enters that one, as
  [the screen editor](kernal.md#the-screen) does with a person's keys: the screen shows the long line whole, and BASIC
  gets none of it, or only what follows its 80th character. For one key alone, which `GET` takes, use the monitor's own
  command, such as `'monitor keybuf 1'`, or `'monitor keybuf \x0d'` for RETURN. `keybuf` drops the spaces that its
  text begins with, so write such a space as `\x20`, as `type` does.
- **Memory.** `monitor m c0 c0` prints a byte, `monitor > c0 01` writes one, and every other command of VICE's monitor
  works the same way. The C64 stands still while the monitor answers and runs on with the next step that waits. A
  check that is a program of its own, such as `tools/vice-short-bits.mjs`, takes the bytes out of `m`'s rows with
  `memoryBytes` of `tools/vice.mjs`, which reads the C64's rows, `>C:`, and the drive's, `>8:`.
- **A refused command.** When the monitor refuses a line or a part of it, as in `monitor > c000 78 zz`, a row of its
  answer begins with `ERROR -- `. The step then fails with that answer, so no check runs on with half of its program in
  memory. A command that the monitor takes and can't do, such as a `load` of a file that isn't there, gives a text
  without `ERROR -- `, and its step passes, so read what such a step prints.
- **A long command.** Keep the line of a `monitor` step within 260 characters. On VICE 3.7.1, on 2026-12-28, the
  monitor carried out a `keybuf` line of 261 characters twice, without an error, and refused longer ones. `type` sends
  a long line in parts, so a line's length doesn't stop it.
- **A routine without a command.** Its caller stands at `$C000`, 49152, above BASIC's memory, which ends at `$A000`. The
  caller sets the registers and the zero page that the routine reads, stores what the check asks for where `monitor m`
  reads it, and ends with `RTS`, `60`, so BASIC goes on. A step the routine needs, such as `'deck play'`, stands before
  the `type` that starts it. `ready` waits until the routine has returned, and `PRINT 6*7` gives `wait` a text that the
  typed line doesn't hold. A routine that takes and returns only registers needs no caller: `SYS` loads them from
  `$030C` to `$030F` and stores them there, as [basic.md](basic.md#io-statements) says.
- **Speed.** The C64 runs as fast as it can. Put `warp off` before a step whose result depends on how long it runs, such
  as how far a tape has come, because `run` counts this computer's milliseconds.
- **The disk.** `--disk` attaches the image read-only, so VICE shows no write to it. With a file to make as well, as
  in `--disk sample.d64 --disk-out written.d64`, the drive gets a copy that it can write to, and the image stays as it
  is. After the last step the tool takes the copy out of the drive, which has VICE write to it what the head wrote,
  and puts it at that path, where no file may be yet. A run whose copy can't be made or read back exits 1, and one
  whose step fails gives none. On VICE 3.7.1, on 2026-12-28, the disk of a run that only loaded `SAMPLE` was the image
  byte for byte.
- **The drive.** With `--disk`, `monitor dev 8:` turns the monitor to the 1541 until `monitor dev c:` turns it back.
  Meanwhile its commands for memory and registers ask the drive, while `monitor keybuf 1` still types on the C64.
  There `monitor io 1c00` prints the registers of the drive's second VIA and the track that its head is on,
  `Head is on track: 17.0` after the `LOAD"SAMPLE",8` above on VICE 3.7.1, and `monitor r` prints its processor's
  registers. Every step but `monitor` is about the C64 all the while, so `type`, `wait` and `screen` still work. An
  address that starts with `8:` or `c:` names a memory for one command, such as `monitor m 8:1c00 1c01`, but `io`
  prints nothing for a memory that the monitor isn't turned to. One step can turn the monitor, ask and turn it back,
  `'monitor device 8: ; io 1c00 ; device c:'`. `monitor trace exec 8:c508` prints two lines each time the drive's CPU
  comes to that address, which the tool drops: `'monitor logname "head.log"'` and `monitor log on` before it keep them
  in a file, among the monitor's other answers. [The check of the homing](dos1541.md#the-homing-on-an-emulator) is
  made this way.
- **A routine of the drive without a command.** Nothing the C64 sends runs code of the check's in the drive, so the
  check builds a ROM for itself: in a copy of the repository outside it, a command of the DOS gets a call of the
  routine and keeps what the check asks for in free bytes of the drive's zero page, `./build/build.ps1` builds the ROMs
  there, and `--roms <the copy's artifacts/roms>` runs them, with `--disk-out` when the routine writes and
  `'monitor m 8:60 67'` for the bytes. No commit holds such a ROM. The check of
  [a sector's write](dos1541.md#writing-a-sector) is made this way.

## In CI

The `build-and-test` job of `.github/workflows/ci.yml` installs VICE after the tests and runs
`node tools/vice-sample-disk.mjs` on the ROMs it built, on every pull request, in the merge queue, on the default branch
and before a version is tagged
([ADR-1027](../../decisions/1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md), by which a change that
breaks this can't land). The tool plays the [sample disk](simulator.md#machine), once on PAL and once on NTSC: the
directory, `MENU` as the disk's first program, `SAMPLE` and `SAMPLE BASIC`. It prints the steps and the last screen,
and exits 1 when a step fails on either machine.

Its `STEPS` hold the directory's rows, those of the disk that `tools/c64sim/sample-disk.mjs` writes, and the rows the
programs print, worked out from the listings in `tools/fixtures/` by BASIC V2's published rules, so a change to a
listing changes them too. The rows with `RND`'s and `FRE`'s numbers aren't compared. To see a failure from CI on a
machine with VICE, run `./build/build.ps1` and then the tool.

## Short Bits on the Bus

`node tools/vice-short-bits.mjs` checks that the drive reads the shortest bits the serial bus allows a talker. The table
"Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference Guide, one of
[the design's references](../own-roms.md#references), gives a talker 20 µs at least of CLK low and of CLK high. The
check holds each for 20 of the C64's cycles, 20.3 µs on a PAL machine and just under the table's figure, 19.6, on an
NTSC one, by the clocks on the Guide's page 351. The KERNAL here never sends such bits, as
[iec.md](iec.md#the-published-timings) says. The check needs 64tass beside VICE and the built ROMs. Run it after a
change of the drive's `bus_receive`: CI doesn't.

- **The talker** is `tools/fixtures/short-bits.asm`. The tool assembles it and writes it to `$C000` with the monitor's
  `>`, and `SYS49152` runs it. It prints the drive's status, sends LISTEN, channel 15, a command and UNLISTEN with the
  screen off, and prints the status again.
- **The result.** The first status is 73, that of a drive just started. The second is 30, since the command is an `N`
  whose name is too long, which writes nothing. The tool also compares the command with the bytes in the drive's memory,
  which `monitor device 8: ; m 200 239 ; device c:` prints. It does all this on PAL and on NTSC, and exits 1 when one of
  them differs. The drive's annex has [what it showed](dos1541.md#the-published-timings).
- **Other ROMs.** `--roms <folder>` runs the check on the ROMs of another build. It is the only option the tool takes,
  since it chooses each run's machine and disk itself.

`tools/vice-short-bits.test.mjs`, which needs no VICE, holds the talker to its 20 cycles on the test machine.

## The RS-232 Lines

`--rs232 <baud>` puts a device on the user port's RS-232 lines, and the tool plays that device. `x64sc` turns the levels
that the C64 writes to Sout into bytes, turns the device's bytes into levels on Sin, and passes both over a connection
within this computer (VICE's manual, section 6.12, "RS232 settings"). A program that sends through
[the KERNAL's channel](kernal.md#rs-232), which takes about 2 seconds:

```shell
node tools/vice.mjs --rs232 1200 'type OPEN2,2,0,CHR$(8):PRINT#2,"HELLO"' 'sent 48 45 4c 4c 4f 0d'
```

- **What the C64 sends.** `sent` runs until the C64 has sent its bytes, and fails when one differs, when one more comes
  right behind them or when they don't come within two minutes. For one more it waits two characters' time and 150 ms,
  which it counts as `run` does. A byte that comes later is left to the next `sent`, which goes on behind the first
  one's bytes, and without one only the list at the end shows it. Each byte is two hexadecimal digits, as the monitor's
  `>` takes them. At the end the tool prints every byte the C64 sent, as a `sent` step for them all, after a step that
  failed too, so a run without `sent` shows them as well.
- **What the C64 receives.** `feed` sends its bytes to the C64, one right behind the other, and doesn't wait until they
  have arrived. One that comes while nothing in the C64 reads the line is lost, so start the program that receives
  before it.
- **The rate** is the one the channel is opened with: at another one the bytes come out wrong or not at all, and nothing
  else says so. It is a whole number, so 134 stands for 134.5 baud. The manual names rates from 300 baud to 57600, and
  `x64sc` 3.7.1 reads the slower ones that the channel has too, from 50 baud.
- **Another format.** The device reads 8 data bits and one stop bit. A frame of 10 bits in another format comes as a
  byte all the same, whose bits above the data bits are the parity bit, the first of two stop bits or both, as the
  format has them. This opens the channel with 7 data bits and mark parity, so bit 7 of each byte is 1:

  ```shell
  node tools/vice.mjs --rs232 1200 'type OPEN2,2,0,CHR$(40)+CHR$(160):PRINT#2,"HELLO"' 'sent c8 c5 cc cc cf 8d'
  ```

- **Both directions without the KERNAL.** This program of 16 bytes copies Sin, bit 0 of `$DD01`, to Sout, bit 2 of
  `$DD00`, until the machine is reset, so each byte that is fed comes back. No step that waits for BASIC works behind
  it:

  ```shell
  node tools/vice.mjs --rs232 1200 'monitor > c000 78 ad 01 dd 29 01 0a 0a 09 03 8d 00 dd 4c 01 c0' 'type SYS49152' \
    'feed 41 00 ff 0d' 'sent 41 00 ff 0d'
  ```

- **Both directions through the KERNAL.** This loop of 32 bytes reads a character with `CHKIN`, `GETIN` and `READST`
  and sends it back with `CHKOUT` and `CHROUT`, until the machine is reset, so each byte that is fed comes back
  through [the channel's](kernal.md#rs-232) two buffers. No step that waits for BASIC works behind it:

  ```shell
  node tools/vice.mjs --rs232 1200 \
    'monitor > c000 a2 02 20 c6 ff 20 e4 ff 48 20 b7 ff 29 08 d0 0c a2 02 20 c9 ff 68 20 d2 ff 4c 00 c0 68 4c 00 c0' \
    'type OPEN2,2,0,CHR$(8):SYS49152' 'run 1500' 'feed 41 00 ff 0d' 'sent 41 00 ff 0d'
  ```

- **What the KERNAL makes of another format.** A byte that is fed is a frame of 10 bits, so in another format its bits
  above the data bits are the parity bit, as in what is sent. This loop of 44 bytes waits for each character that
  [the channel](kernal.md#rs-232) receives and sends it back with its status behind it, until the machine is reset.
  It waits for `$029B` and `$029C` to differ, so each status is read behind its own character. With 7 data bits and even
  parity every other byte here has a wrong parity bit, whose status is 1. The 1 comes as `81`, since it is sent with
  even parity too, and the character `7F` as `FF`. No step that waits for BASIC works behind it:

  ```shell
  node tools/vice.mjs --rs232 1200 \
    'monitor > c000 a2 02 20 c6 ff ad 9b 02 cd 9c 02 f0 f8 a2 02 20 c6 ff 20 e4 ff 48 20 b7 ff 48 a2 02 20 c9 ff' \
    'monitor > c01f 68 aa 68 20 d2 ff 8a 20 d2 ff 4c 05 c0' 'type OPEN2,2,0,CHR$(40)+CHR$(96):SYS49152' 'run 1500' \
    'feed 41 c1 00 80 ff 7f 55 d5' 'sent 41 00 41 81 00 00 00 81 ff 00 ff 81 55 00 55 81'
  ```

- **What it doesn't show.** The tool gets bytes and no levels, so it tells nothing of a stop bit that is too short or of
  the time between two characters. [The test machine's peer](simulator.md#the-rs-232-peer) reads the bits themselves.
- **Bit lengths.** A routine of a check's own counts on VICE how many bit lengths the channel takes to send, without
  `--rs232`: CIA 2's timer B, with bits 6 and 5 of `$DD0F` at 1 and 0, counts the underflows of timer A, which times
  each bit (*Commodore 64 Programmer's Reference Guide*, page 435, and [kernal.md](kernal.md#rs-232)). For an NMI that
  no CIA raised, as RESTORE's is, the routine pushes a return address and the status and jumps to `$FE43`.

[What the KERNAL's channel sends there](kernal.md#rs-232) is in the KERNAL's annex, under "On an emulator".

## The Tape

- **The image.** A TAP image of version 1 holds each pulse as a byte of 8 cycles, or as a 0 and the cycles in three
  bytes (VICE's manual, [The emulator file formats](https://vice-emu.sourceforge.io/vice_17.html), "The raw tape image
  format"). `x64sc` 3.9 opens none without data, so `--tape` makes a missing file with 64 short pulses, which a `SAVE`
  from the tape's start records over. An image that exists is changed by what is recorded on it.
- **An image from pulses.** `tapeImage` of `tools/vice.mjs` makes such an image from a list of pulses in cycles, and
  `tapePulses` reads one back, so a check can play what `encodeProgram` and `encodeBlock` of
  [the tape format](simulator.md#the-tape-format) give, on a tape off its speed or with a fault too. This program of one
  line, on a tape that runs 30 percent fast, loads and prints `HI`:

  ```shell
  node --input-type=module -e 'import { writeFileSync } from "node:fs";
    import { encodeProgram } from "./tools/c64sim/tape-format.mjs";
    import { tapeImage } from "./tools/vice.mjs";
    const bytes = [11, 8, 10, 0, 153, 34, 72, 73, 34, 0, 0, 0];
    const pulses = encodeProgram({ name: "HI", start: 0x0801, bytes });
    writeFileSync("fast.tap", tapeImage(pulses.map((pulse) => pulse * 0.7)));'
  node tools/vice.mjs --tape fast.tap 'type LOAD' 'wait PRESS PLAY' 'deck play' 'wait LOADING' ready 'type RUN' \
    'row HI'
  ```

  For an NTSC machine, give `tapeImage` a second argument, `true`, and the tool `--ntsc`. What the tool prints of the
  tape at the end tells the pulses apart at the fixed lengths of `pulseType`, so it names no copy on a tape as fast as
  this one.
- **The keys.** `deck` sends the monitor's `tapectrl`: 0 is STOP, 1 PLAY, 2 F.FWD, 3 REWIND and 4 RECORD. A `SAVE`
  needs `--tape`: without an image, RECORD moves nothing and leaves the sense line at 1, so the `SAVE` would wait at
  its prompt, and the tool refuses `deck record`. The other keys go down without one: on VICE 3.7.1, on 2026-12-29, on
  a PAL machine, `$01` read `$07` behind PLAY, F.FWD and REWIND each, the sense line at 0 and the motor on. VICE lets a
  key up itself at the end of the tape.
- **Winding back.** `'deck stop' 'deck rewind' 'run 3000' 'deck stop'` winds the tape of a short program back to its
  start, since [the KERNAL's interrupt](kernal.md#interrupts) runs the motor while REWIND is down at BASIC's prompt.
  Then `'type LOAD' 'wait PRESS PLAY' 'deck play' 'wait LOADING' ready` loads from it, after the ten seconds of the
  C64's time for which [`FOUND`](kernal.md#the-tape) stands on the screen. `wait` also finds an earlier
  prompt that still stands on the screen, so clear the screen before a second one, with `'type PRINT CHR$(147)'`.
- **The place.** The monitor's `help` lists no command that prints how far the tape has come, on VICE 3.7.1. Of
  `tapectrl`'s other numbers, 5 resets the deck and 6 its counter. The pulses that the tool prints at the end are the
  whole image's, wherever the tape stopped.
- **The result.** At the end the tool takes the image out, which writes it to its file, and reads its pulses with
  `decodeTape` and `decodePrograms` of [the tape format](simulator.md#the-tape-format). It prints the pulses' lengths,
  each copy of a block, and each program with whether the C64's memory holds the same bytes at its addresses.

[What the checks of `SAVE`, `LOAD` and `VERIFY` showed](kernal.md#on-an-emulator) is in the KERNAL's annex.

## What It Doesn't Settle

- VICE is a model too, so an answer is recorded as an emulator's. That is no reason to ask for the device, unless the
  maintainer does. Where VICE and a published description differ, the check's record names both.
- `x64sc` 3.9 often aborts as it starts when it is given `-logfile`, so the tool doesn't pass it.
- What a real tape, deck or drive does, such as how a worn tape reads, needs one. Where the 1541's head stands after its
  homing doesn't: VICE's answer settles it, and no real drive is asked for
  ([ADR-1041](../../decisions/1041-vice-settles-where-the-homing-leaves-the-head-and-no-real-1541-is-asked-for.md)).
