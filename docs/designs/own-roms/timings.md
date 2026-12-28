# C64 ROMs: the Timings

An annex of [the ROMs' design](../own-roms.md). It lists each timing of the ROMs beside its published figure, with the
figure's source, what the ROMs measure and the verdict. `node tools/timings.mjs` measures them on the
[test machine](simulator.md), PAL and NTSC, and prints the same rows; run `./build/build.ps1` before it.

## Verdicts

[ADR-1007](../../decisions/1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) says when a timing
matches: a figure someone counted is matched by the same number only, and one someone timed within 10% of the times its
text stands for. The report prints one of these:

| Verdict | Means |
| --- | --- |
| matches | Every measured value is within the rule |
| differs | At least one isn't |
| differs, with a reason | The ROMs keep the difference, for the reason of the decision record it names |
| no published figure | No source was found, so the value is only reported |
| no verdict: uncited | The figure's source names no one who took it, so the figure is shown and judges nothing |

A protocol's limit, such as the 1000 µs a listener on the serial bus has to accept a byte, is no figure to match and has
no row here ([ADR-1031](../../decisions/1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md):
it binds the party it names). [iec.md](iec.md#a-byte) says how the ROMs keep the bus's limits.

## Figures

The measured values were taken on 2026-12-28. They change with the ROMs' code, the interrupt's lengths most of all:
`node tools/timings.mjs` prints the current ones.

Each row holds on both machines, unless it names one or gives a value for each. Where the measured values of a row
aren't all the same, it gives the most frequent one, then the lowest and the highest.

| Timing | Published | Source | Measured | Verdict |
| --- | --- | --- | --- | --- |
| Reset to `READY.`, seconds | about 2 | [After Life](#sources) | 0.09 PAL, 0.08 NTSC | differs: faster by choice, [ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) |
| CIA 1 timer A's latch, NTSC | `$4295` | [Mapping](#sources), page 179 | `$4295` | matches |
| CIA 1 timer A's latch, PAL | `$4025` | [worked out](#the-clock) from the PAL clock | `$4025` | matches |
| Clock, jiffies a minute | 3600 | [Mapping](#sources), locations 160-162, page 30: 60 a second | 3600 | matches |
| Cursor blink, jiffies a change | 20 | [Mapping](#sources), location 205, pages 39-40 | 20 | matches |
| Held key, jiffies to its first repeat | 22 | [Mapping](#sources), location 652, page 58 | 22 | matches |
| Held key, jiffies between later repeats | 4 | [Mapping](#sources), location 651, page 58 | 4 | matches |
| Interrupt with no key down, cycles, PAL | - | none found | 193 (193 to 248) | no published figure |
| Interrupt with no key down, cycles, NTSC | - | none found | 193 (186 to 248) | no published figure |
| Interrupt with SPACE held, cycles | - | none found | 1422 (1415 to 1479) | no published figure |
| `LOAD` of 8 blocks, seconds, PAL | 7 | [COMPUTE!](#sources) | 6.60 | matches |
| `LOAD` of 8 blocks, seconds, NTSC | 7 | [COMPUTE!](#sources) | 6.35 | matches |
| `LOAD` of 31 blocks, seconds, PAL | 21 | [COMPUTE!](#sources) | 22.58 | matches |
| `LOAD` of 31 blocks, seconds, NTSC | 21 | [COMPUTE!](#sources) | 21.75 | matches |
| `LOAD` of 122 blocks, seconds, PAL | 75 | [COMPUTE!](#sources) | 86.10 | differs: accepted, [ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) |
| `LOAD` of 122 blocks, seconds, NTSC | 75 | [COMPUTE!](#sources) | 82.93 | matches |
| `LOAD` of 8 blocks, jiffies `TI` loses | - | [C64-Wiki](#sources): "a small number", no count | 0 | no published figure |
| Creative Computing benchmark, seconds | 1:53 | [Creative Computing](#sources), page 6 | 124.69 PAL, 121.05 NTSC | matches |
| Delay loop of 10,000 passes, seconds | `000011` | [Programmer's Reference Guide](#sources), page 89 | 11.38 PAL, 11.05 NTSC | matches |
| PCW benchmark 1, seconds | 1.2 | [Wikipedia](#sources) | 1.36 PAL, 1.32 NTSC | no verdict: uncited |
| PCW benchmark 2, seconds | 9.3 | [Wikipedia](#sources) | 9.59 PAL, 9.31 NTSC | no verdict: uncited |
| PCW benchmark 3, seconds | 17.6 | [Wikipedia](#sources) | 18.12 PAL, 17.59 NTSC | no verdict: uncited |
| PCW benchmark 4, seconds | 19.5 | [Wikipedia](#sources) | 20.08 PAL, 19.49 NTSC | no verdict: uncited |
| PCW benchmark 5, seconds | 21.0 | [Wikipedia](#sources) | 22.09 PAL, 21.44 NTSC | no verdict: uncited |
| PCW benchmark 6, seconds | 29.5 | [Wikipedia](#sources) | 32.70 PAL, 31.74 NTSC | no verdict: uncited |
| PCW benchmark 7, seconds | 47.5 | [Wikipedia](#sources) | 51.12 PAL, 49.63 NTSC | no verdict: uncited |
| PCW benchmark 8, seconds | 119.3 | [Wikipedia](#sources) | 115.78 PAL, 112.40 NTSC | no verdict: uncited |

`tools/timings.test.mjs` holds the latch, the clock and the blink to their figures on both machines, `LOAD` to
[its limits](#load), and the Creative Computing benchmark and the delay loop to 10% of theirs.
`tools/roms-kernal-keyboard.test.mjs` holds a held key's repeats. No test holds the interrupt's length, which changes
with the code of the interrupt, or the jiffies `TI` loses in a `LOAD`: the report gives today's, and
`tools/timings.test.mjs` checks only that lost jiffies are counted right. None holds the PCW benchmarks' times either,
because an uncited figure judges nothing.

## What Is Measured

Every row starts from a machine whose `READY.` has just shown after a reset. Only the rows of `LOAD` have a drive.

- **Reset to `READY.`:** the time from the reset until the screen shows `READY.`, in cycles over the machine's clock:
  985,248 Hz on PAL and 1,022,730 Hz on NTSC. The published "approximately 2 seconds" is read as 1.5 to 2.5 seconds.
- **The latch:** the value the KERNAL wrote to `$DC04` and `$DC05`.
- **The clock's rate:** the time in which `$A0`-`$A2` counts 300 jiffies, worked out for a minute and rounded to a whole
  jiffy. A minute shows an error that a second hides: a latch 2 cycles too long is still 60 jiffies a second, and is
  3,599 a minute.
- **The blink:** the jiffies between nine changes of the character at the cursor.
- **The repeats:** SPACE is held at the prompt, and each change of the cursor's column counts as a character entered.
  The first repeat counts from the character that the key enters as it goes down.
- **The interrupt's length:** the CPU's cycles from taking the interrupt to the end of its `RTI`, for 240 interrupts,
  four seconds of them. The cycles the VIC-II takes from the CPU to draw the screen aren't counted. The longer ones
  flip the cursor or enter a character.
- **`LOAD`'s time:** `LOAD"*",8,1` is typed at the prompt, and the time runs from the moment the editor takes RETURN
  until the next `READY.` with the cursor below it. The file is the only one on the disk, its blocks are full, and the
  bytes after its two-byte load address are zeros, which hold no BASIC line, so nothing but `LOAD` takes time.
- **The jiffies `TI` loses:** the times CIA 1's timer A reaches its end in the same `LOAD`, one for each jiffy, less the
  jiffies `$A0`-`$A2` counted. An interrupt asked for as the count begins or ends is served first, so a jiffy that is
  only late isn't lost.
- **The BASIC programs:** the time from the RETURN key of `RUN` until `READY.` shows and the cursor blinks, in cycles
  over the machine's clock. The delay loop's is the jiffy clock's count at that point, which the program sets to 0 as it
  starts: the loop prints `000011` on both machines.

### BASIC's Speed

This section's measured figures were taken on 2026-12-23 on the test machine, and change with the ROMs' code.
`node tools/timings.mjs` gives the times of the programs as they are listed, and the percentages over a figure, the 0.16
seconds and the 21 cycles are worked out from those times. The tool doesn't print the other two kinds: the 650 jiffies
are the delay loop's time, taken the same way, with its spaces removed, and the shares of the benchmark's time are from
a profile, which counted the cycles spent in each part while the program ran.

`tools/basic-benchmarks.mjs` holds the programs as they are published, but for the comments, which have this project's
words after a `REM`, and the three corrections to *Personal Computer World*'s listings below. The spaces and the line
numbers stay, because BASIC reads each space whenever it passes one and, in these programs, whose line numbers are all
below 256, looks for the line of a `THEN` or a `GOSUB` from the program's start. The delay loop shows how much a space
is: it passes the space before `NEXT` 10,000 times, and without the program's spaces it takes 650 jiffies on NTSC, not
663, and prints `000010`.

The listings of *Personal Computer World* are corrected in three places. Benchmark 1 counts to 1000, not to the 100 the
magazine prints, because the published times fit 1000. The `<` that the magazine's printer dropped from each `IF` is
back. Benchmark 4 has `+ 4 - 5`, as benchmarks 5 to 7 do, where the magazine prints `+ 5 - 5`. The magazine gives no
times for a Commodore 64; the ones in the table are from an uncited row of Wikipedia's.

The Creative Computing benchmark takes 10% longer than its figure on PAL and 7% longer on NTSC, and stays within the
rule. A forum member gives 123 seconds for the same program on a C64 ([the forum](#sources)). Its squares, roots and
random numbers are nearly all multiplications: on PAL, 54% of the time goes to the loop of `MLTPLY` in
`roms/basic/basic.asm` that adds and shifts one bit at a time, 5% to the VIC-II drawing the screen and 1% to the
KERNAL's interrupt. That loop is Microsoft's, unchanged, and the program prints the same accuracy, 0.00104, as the
forum gives for a C64. No shorter interrupt would bring the time to 1:53, and BASIC stays Microsoft's code, so the
ROMs keep it.

On PAL the benchmark is 0.16 seconds below the rule's limit of 124.85, so a change that makes each interrupt about 21
cycles longer fails its test.

### The clock

*Mapping the Commodore 64 & 64C* gives the latch as 17,045, `$4295`, on a machine of 1,022,730 Hz, for an interrupt
"approximately" every 1/60 second. A PAL machine's clock is 985,248 Hz, which the book rounds to 985,250: a sixtieth of
either is 16,420.8 cycles, so the nearest latch is 16,421, `$4025`. The test machine's timer takes one cycle more than
its latch from one interrupt to the next, so its clock counts 3,599.7 jiffies a minute on PAL and 3,599.9 on NTSC, which
is 3,600 to the nearest one.

### LOAD

[ADR-1008](../../decisions/1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) keeps the ROMs' own `LOAD`
speed and sets limits 25% below and above COMPUTE!'s times. The test fails outside them, on either machine:

| Blocks | COMPUTE!'s time | Limits |
| --- | --- | --- |
| 8 | 7 seconds | 5.25 to 8.75 seconds |
| 31 | 21 seconds | 15.75 to 26.25 seconds |
| 122 | 75 seconds | 56.25 to 93.75 seconds |

The test machine runs the drive at the C64's clock, not at a 1541's 1 MHz, so the measured times are up to 1.5% too long
on PAL and up to 2.3% too short on NTSC
([ADR-1009](../../decisions/1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md)).

`TI` counts on through a `LOAD`, however long the file is. The drive takes `TALK`'s command byte at once and opens the
file while it holds CLK, as [dos1541.md](dos1541.md#the-pending-open) says, and the KERNAL serves interrupts while it
[waits for CLK high](iec.md#the-c64-listening). It serves none while it moves a byte, which takes less than a jiffy
here, so the clock counts some jiffies late and misses none.

The report keeps the row, though it has no figure to match, because the C64-Wiki says that the bus costs a C64 some
jiffies: a wait for the drive of two jiffies or more in which the KERNAL serves no interrupt shows there as a number
above 0. `TI` does stand still in such a wait where the KERNAL talks to a drive at work, as in
`OPEN 1,8,15,"I":PRINT#1,"I"`: the drive holds DATA until its command is whole, and [a talker](iec.md#a-byte) serves no
interrupt from its "ready to send" until the byte is sent.

## Adding a Timing

A timing is an entry of `TIMINGS` in `tools/timings.mjs`: its name, its figure for each machine that has one, made with
`counted`, `timed` or, for a figure without a source, `uncited`, a function that measures it, and, when it needs the
drive, one that makes the disk. It gets a row in [the table](#figures) with its source and a line under
[What Is Measured](#what-is-measured). The date above the table is that of every measured value in it, so measure them
all again and change it too.

## Sources

Read on 2026-12-22.

- **Mapping:** Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>.
- **After Life:** *An After Life User's Guide to the C64*, <https://c64os.com/c64os/afterlifeguide/>: a C64 "powers on
  and is ready to accept input in approximately 2 seconds".
- **COMPUTE!:** "TurboDisk", COMPUTE!, issue 59, April 1985, page 86,
  <https://www.atarimagazines.com/compute/issue59/turbodisk.php>: the times of a normal `LOAD` from a 1541.
- **C64-Wiki:** "TI", <https://www.c64-wiki.com/wiki/TI>: "when communicating over the IEC bus, a small number of
  jiffies will be lost".
- **Creative Computing:** "Creative Computing Benchmark", *Creative Computing*, March 1984, page 6,
  <https://archive.org/details/creativecomputing-1984-03>.
- **The forum:** carlsson, "David Ahl's benchmark", CreatiVEmu Forum, 17 December 2013,
  <https://www.madrigaldesign.it/forum/viewtopic.php?t=139>: "Commodore 64: 123 sec - 0,00104".
- **Programmer's Reference Guide:** *Commodore 64 Programmer's Reference Guide* (Commodore, 1982),
  <https://archive.org/details/c64-programmer-ref>.
- **PCW:** Peter Rodwell, "Benchmarks Summary", *Personal Computer World*, December 1983, pages 238 and 241,
  <https://archive.org/details/PersonalComputerWorld1983-12>: the eight listings, and times of other machines.
- **Wikipedia:** "Rugg/Feldman benchmarks", <https://en.wikipedia.org/wiki/Rugg/Feldman_benchmarks>: a row of times for
  the Commodore 64 that names no one who took them.
